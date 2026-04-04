import { promises as fs } from "node:fs";
import { safePath } from "../../../lib/agent/security";

// Minimal read models for dashboard-only aggregation.
type AgentRun = {
  tool: string;
  status: "ok" | "error";
  durationMs?: number;
  createdAt: string;
};

type IncidentReport = {
  id: string;
  confidence: "low" | "medium" | "high";
  hypotheses: Array<{ title: string }>;
};

type IncidentLabel = {
  reportId: string;
  trueRootCause: string;
};

type SnapshotMetric = {
  metric: string;
  service: string;
  unit: string;
  points: Array<{ ts: string; value: number }>;
};

type SnapshotChange = {
  ts: string;
  type: "deploy" | "config" | "experiment";
  service: string;
  summary: string;
  actor: string;
};

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Loose text matcher for root-cause label vs. hypothesis title.
// This is intentionally lightweight for demo data and can be replaced
// with stronger matching logic once labels become richer.
function isMatch(rootCause: string, hypothesisTitle: string) {
  const a = normalize(rootCause);
  const b = normalize(hypothesisTitle);
  return a.includes(b) || b.includes(a);
}

// Small percentile helper used by both latency trend and tool summaries.
function percentile(values: number[], p: number) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[index];
}

// Bucket timestamp to UTC hour for trend charts.
function toHourBucket(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "invalid";
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
    date.getUTCDate()
  ).padStart(2, "0")} ${String(date.getUTCHours()).padStart(2, "0")}:00Z`;
}

// Safe JSON loader scoped to workspace root by `safePath`.
async function readJson<T>(relativePath: string): Promise<T> {
  const file = safePath(relativePath);
  const raw = await fs.readFile(file, "utf8");
  return JSON.parse(raw) as T;
}

// Dashboard API aggregates data from local stores into chart-ready view models.
export async function GET() {
  try {
    // Read all source stores in parallel to minimize API latency.
    const [runStore, reportStore, labelStore, snapshot] = await Promise.all([
      readJson<{ runs: AgentRun[] }>(".agent-observability/agent-runs.json"),
      readJson<{ reports: IncidentReport[] }>(".agent-observability/incident-reports.json"),
      readJson<{ labels: IncidentLabel[] }>(".agent-observability/incident-labels.json"),
      readJson<{ metrics: SnapshotMetric[]; changes: SnapshotChange[] }>(
        ".agent-observability/snapshot.json"
      )
    ]);

    const runs = runStore.runs ?? [];
    const reports = reportStore.reports ?? [];
    const labels = labelStore.labels ?? [];

    // 1) Health trend: request volume + error rate + latency per hour bucket.
    const runBuckets = new Map<
      string,
      { total: number; errors: number; durations: number[]; p95Ms: number }
    >();
    for (const run of runs) {
      const bucketKey = toHourBucket(run.createdAt);
      const current = runBuckets.get(bucketKey) ?? { total: 0, errors: 0, durations: [], p95Ms: 0 };
      current.total += 1;
      if (run.status === "error") current.errors += 1;
      if (typeof run.durationMs === "number") current.durations.push(run.durationMs);
      runBuckets.set(bucketKey, current);
    }

    const healthTrend = [...runBuckets.entries()]
      .map(([bucket, data]) => ({
        bucket,
        total: data.total,
        errorRate: data.total === 0 ? 0 : Number((data.errors / data.total).toFixed(4)),
        avgMs:
          data.durations.length === 0
            ? 0
            : Number(
                (
                  data.durations.reduce((sum, value) => sum + value, 0) / data.durations.length
                ).toFixed(2)
              ),
        p95Ms: percentile(data.durations, 95)
      }))
      .sort((a, b) => a.bucket.localeCompare(b.bucket));

    // 2) Quality metrics: Top1/Top3 hit rates and high-confidence false positives.
    const labelByReportId = new Map(labels.map((item) => [item.reportId, item]));
    let labeledReports = 0;
    let top1Hits = 0;
    let top3Hits = 0;
    let highConfidenceMistakes = 0;

    for (const report of reports) {
      const label = labelByReportId.get(report.id);
      if (!label) continue;
      labeledReports += 1;
      const top1 = report.hypotheses[0];
      const top3 = report.hypotheses.slice(0, 3);
      const top1Hit = top1 ? isMatch(label.trueRootCause, top1.title) : false;
      const top3Hit = top3.some((item) => isMatch(label.trueRootCause, item.title));
      if (top1Hit) top1Hits += 1;
      if (top3Hit) top3Hits += 1;
      if (!top3Hit && report.confidence === "high") highConfidenceMistakes += 1;
    }

    const safeDiv = (n: number, d: number) => (d === 0 ? 0 : Number((n / d).toFixed(4)));
    const quality = {
      reports: reports.length,
      labels: labels.length,
      coverage: safeDiv(labeledReports, reports.length),
      top1HitRate: safeDiv(top1Hits, labeledReports),
      top3HitRate: safeDiv(top3Hits, labeledReports),
      highConfidenceFalsePositiveRate: safeDiv(highConfidenceMistakes, labeledReports)
    };

    // 3) Timeline panel: expose core series and change events for visual correlation.
    const p99Metric = snapshot.metrics.find(
      (item) => item.metric === "feed_api_p99_ms" && item.service === "feed-api"
    );
    const errorRateMetric = snapshot.metrics.find(
      (item) => item.metric === "feed_api_error_rate" && item.service === "feed-api"
    );

    const timeline = {
      p99Series: p99Metric?.points ?? [],
      errorRateSeries: errorRateMetric?.points ?? [],
      changes: snapshot.changes
        .slice()
        .sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime())
    };

    // Response shape is intentionally UI-friendly to keep frontend thin.
    return Response.json({
      generatedAt: new Date().toISOString(),
      health: {
        totalRuns: runs.length,
        latestP95Ms: healthTrend.length > 0 ? healthTrend[healthTrend.length - 1].p95Ms : 0,
        latestErrorRate:
          healthTrend.length > 0 ? healthTrend[healthTrend.length - 1].errorRate : 0,
        trend: healthTrend
      },
      quality,
      timeline
    });
  } catch (error) {
    // Convert backend aggregation failures into explicit JSON errors for dashboard UI.
    const message = error instanceof Error ? error.message : "Unknown dashboard error";
    return Response.json({ error: message }, { status: 500 });
  }
}
