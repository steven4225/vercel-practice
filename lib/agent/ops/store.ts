import { promises as fs } from "node:fs";
import path from "node:path";
import { AGENT_CONFIG } from "../config";
import { safePath } from "../security";

// Ops store centralizes local read models (snapshot/report/label/run log)
// so tools can stay thin and focus on input/output contracts.
export type MetricPoint = {
  ts: string;
  value: number;
};

export type MetricSeries = {
  metric: string;
  service: string;
  unit: string;
  labels: Record<string, string>;
  points: MetricPoint[];
};

export type LogEntry = {
  ts: string;
  level: "info" | "warn" | "error";
  service: string;
  message: string;
  traceId?: string;
};

export type ChangeEvent = {
  ts: string;
  type: "deploy" | "config" | "experiment";
  service: string;
  summary: string;
  actor: string;
};

export type ObservabilitySnapshot = {
  generatedAt: string;
  metrics: MetricSeries[];
  logs: LogEntry[];
  changes: ChangeEvent[];
};

export type IncidentHypothesis = {
  id: string;
  title: string;
  confidence: "low" | "medium" | "high";
  rationale: string;
};

export type IncidentEvidence = {
  type: "metric" | "log" | "change";
  detail: string;
  refs: string[];
  hypothesisIds: string[];
};

export type IncidentReportRecord = {
  id: string;
  symptom: string;
  windowStart: string;
  windowEnd: string;
  hypotheses: IncidentHypothesis[];
  evidence: IncidentEvidence[];
  confidence: "low" | "medium" | "high";
  mitigations: string[];
  verificationSteps: string[];
  createdAt: string;
};

type IncidentReportStore = {
  version: 1;
  reports: IncidentReportRecord[];
};

export type AgentRunEvent = {
  id: string;
  tool: string;
  status: "ok" | "error";
  inputSummary: string;
  outputSummary?: string;
  error?: string;
  durationMs?: number;
  createdAt: string;
};

type AgentRunStore = {
  version: 1;
  runs: AgentRunEvent[];
};

export type IncidentLabel = {
  id: string;
  reportId: string;
  trueRootCause: string;
  notes?: string;
  tags: string[];
  createdAt: string;
};

type IncidentLabelStore = {
  version: 1;
  labels: IncidentLabel[];
};

export type IncidentEvaluation = {
  evaluatedReports: number;
  labeledReports: number;
  unlabeledReports: number;
  top1HitRate: number;
  top3HitRate: number;
  highConfidenceFalsePositiveRate: number;
};

export type ToolRunMetric = {
  tool: string;
  total: number;
  ok: number;
  error: number;
  errorRate: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
};

export type AgentRunMetricsReport = {
  generatedAt: string;
  totalRuns: number;
  byTool: ToolRunMetric[];
};

export type DataQualityIssue = {
  severity: "warning" | "error";
  code: string;
  message: string;
};

export type DataQualityReport = {
  generatedAt: string;
  summary: {
    metricSeries: number;
    metricPoints: number;
    logs: number;
    changes: number;
    errors: number;
    warnings: number;
  };
  issues: DataQualityIssue[];
};

const SNAPSHOT_PATH = ".agent-observability/snapshot.json";
const REPORT_STORE_PATH = ".agent-observability/incident-reports.json";
const AGENT_RUN_STORE_PATH = ".agent-observability/agent-runs.json";
const LABEL_STORE_PATH = ".agent-observability/incident-labels.json";

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

let snapshotCache: CacheEntry<ObservabilitySnapshot> | null = null;
const queryCache = new Map<string, CacheEntry<unknown>>();

// Timestamp helpers are kept tiny and pure for testability/reuse.
function toMs(iso: string) {
  return new Date(iso).getTime();
}

function inWindow(ts: string, start: string, end: string) {
  const value = toMs(ts);
  return value >= toMs(start) && value <= toMs(end);
}

function uid(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function isValidIso(value: string) {
  return !Number.isNaN(Date.parse(value));
}

function getCacheKey(prefix: string, input: unknown) {
  return `${prefix}:${JSON.stringify(input)}`;
}

function getCached<T>(key: string): T | null {
  const entry = queryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    queryCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T) {
  // Keep cache bounded to avoid unbounded memory growth in long-lived processes.
  if (queryCache.size > 256) {
    const firstKey = queryCache.keys().next().value as string | undefined;
    if (firstKey) queryCache.delete(firstKey);
  }
  queryCache.set(key, {
    value,
    expiresAt: Date.now() + AGENT_CONFIG.opsQueryCacheTtlMs
  });
}

// Store bootstrap helpers:
// create file-on-demand to keep first-run setup friction low.
async function ensureReportStoreFile() {
  const target = safePath(REPORT_STORE_PATH);
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    await fs.access(target);
  } catch {
    const initial: IncidentReportStore = { version: 1, reports: [] };
    await fs.writeFile(target, JSON.stringify(initial, null, 2), "utf8");
  }
  return target;
}

async function ensureAgentRunStoreFile() {
  const target = safePath(AGENT_RUN_STORE_PATH);
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    await fs.access(target);
  } catch {
    const initial: AgentRunStore = { version: 1, runs: [] };
    await fs.writeFile(target, JSON.stringify(initial, null, 2), "utf8");
  }
  return target;
}

async function ensureLabelStoreFile() {
  const target = safePath(LABEL_STORE_PATH);
  await fs.mkdir(path.dirname(target), { recursive: true });
  try {
    await fs.access(target);
  } catch {
    const initial: IncidentLabelStore = { version: 1, labels: [] };
    await fs.writeFile(target, JSON.stringify(initial, null, 2), "utf8");
  }
  return target;
}

export async function readSnapshot(): Promise<ObservabilitySnapshot> {
  // Short-lived in-memory cache: many tools read the same snapshot in one request.
  if (snapshotCache && Date.now() <= snapshotCache.expiresAt) {
    return snapshotCache.value;
  }
  const target = safePath(SNAPSHOT_PATH);
  const raw = await fs.readFile(target, "utf8");
  const parsed = JSON.parse(raw) as ObservabilitySnapshot;
  snapshotCache = {
    value: parsed,
    expiresAt: Date.now() + AGENT_CONFIG.opsSnapshotCacheTtlMs
  };
  return parsed;
}

// Validates snapshot integrity before diagnosis to reduce "garbage in, garbage out".
export async function validateObservabilityData(): Promise<DataQualityReport> {
  const cacheKey = getCacheKey("validateObservabilityData", {});
  const cached = getCached<DataQualityReport>(cacheKey);
  if (cached) return cached;

  const snapshot = await readSnapshot();
  const issues: DataQualityIssue[] = [];

  if (!isValidIso(snapshot.generatedAt)) {
    issues.push({
      severity: "error",
      code: "snapshot.generatedAt.invalid",
      message: "snapshot.generatedAt is not a valid ISO timestamp."
    });
  }

  let metricPointCount = 0;
  for (const series of snapshot.metrics) {
    if (!series.metric.trim()) {
      issues.push({
        severity: "error",
        code: "metric.name.missing",
        message: "A metric series has an empty metric name."
      });
    }
    if (!series.service.trim()) {
      issues.push({
        severity: "error",
        code: "metric.service.missing",
        message: `Metric ${series.metric || "<unknown>"} has an empty service.`
      });
    }
    if (series.points.length === 0) {
      issues.push({
        severity: "warning",
        code: "metric.points.empty",
        message: `Metric ${series.metric} (${series.service}) has no points.`
      });
    }

    let prevTs = Number.NEGATIVE_INFINITY;
    for (const point of series.points) {
      metricPointCount += 1;
      const ts = Date.parse(point.ts);
      if (Number.isNaN(ts)) {
        issues.push({
          severity: "error",
          code: "metric.point.ts.invalid",
          message: `Metric ${series.metric} has invalid timestamp: ${point.ts}`
        });
        continue;
      }
      if (ts < prevTs) {
        issues.push({
          severity: "warning",
          code: "metric.point.order",
          message: `Metric ${series.metric} points are not time-ordered.`
        });
      }
      prevTs = ts;
    }
  }

  for (const log of snapshot.logs) {
    if (!isValidIso(log.ts)) {
      issues.push({
        severity: "error",
        code: "log.ts.invalid",
        message: `Log has invalid timestamp: ${log.ts}`
      });
    }
    if (!log.service.trim()) {
      issues.push({
        severity: "error",
        code: "log.service.missing",
        message: "A log entry has an empty service."
      });
    }
  }

  for (const change of snapshot.changes) {
    if (!isValidIso(change.ts)) {
      issues.push({
        severity: "error",
        code: "change.ts.invalid",
        message: `Change event has invalid timestamp: ${change.ts}`
      });
    }
  }

  const errors = issues.filter((item) => item.severity === "error").length;
  const warnings = issues.filter((item) => item.severity === "warning").length;
  const report: DataQualityReport = {
    generatedAt: new Date().toISOString(),
    summary: {
      metricSeries: snapshot.metrics.length,
      metricPoints: metricPointCount,
      logs: snapshot.logs.length,
      changes: snapshot.changes.length,
      errors,
      warnings
    },
    issues
  };
  setCached(cacheKey, report);
  return report;
}

export async function queryMetricWindow(input: {
  metric: string;
  service: string;
  start: string;
  end: string;
}) {
  // Cache by exact query window to reduce repeated scans in iterative agent loops.
  const cacheKey = getCacheKey("queryMetricWindow", input);
  const cached = getCached<any>(cacheKey);
  if (cached) return cached;

  const snapshot = await readSnapshot();
  const series = snapshot.metrics.find(
    (item) => item.metric === input.metric && item.service === input.service
  );
  if (!series) {
    const miss = {
      found: false,
      metric: input.metric,
      service: input.service,
      available: snapshot.metrics.map((item) => ({
        metric: item.metric,
        service: item.service
      }))
    };
    setCached(cacheKey, miss);
    return miss;
  }

  const points = series.points.filter((point) => inWindow(point.ts, input.start, input.end));
  if (points.length === 0) {
    const empty = {
      found: true,
      metric: input.metric,
      service: input.service,
      unit: series.unit,
      labels: series.labels,
      points: []
    };
    setCached(cacheKey, empty);
    return empty;
  }

  const values = points.map((point) => point.value);
  const result = {
    found: true,
    metric: input.metric,
    service: input.service,
    unit: series.unit,
    labels: series.labels,
    min: Math.min(...values),
    max: Math.max(...values),
    latest: points[points.length - 1].value,
    points
  };
  setCached(cacheKey, result);
  return result;
}

export async function searchLogsWindow(input: {
  service?: string;
  level?: "info" | "warn" | "error";
  keyword?: string;
  start: string;
  end: string;
  limit: number;
}) {
  const cacheKey = getCacheKey("searchLogsWindow", input);
  const cached = getCached<any>(cacheKey);
  if (cached) return cached;

  const snapshot = await readSnapshot();
  const keyword = input.keyword?.toLowerCase();
  const logs = snapshot.logs
    .filter((item) => inWindow(item.ts, input.start, input.end))
    .filter((item) => (input.service ? item.service === input.service : true))
    .filter((item) => (input.level ? item.level === input.level : true))
    .filter((item) => (keyword ? item.message.toLowerCase().includes(keyword) : true))
    .sort((a, b) => toMs(b.ts) - toMs(a.ts))
    .slice(0, input.limit);

  const result = {
    count: logs.length,
    logs
  };
  setCached(cacheKey, result);
  return result;
}

export async function listChangesWindow(input: {
  service?: string;
  start: string;
  end: string;
}) {
  const cacheKey = getCacheKey("listChangesWindow", input);
  const cached = getCached<any>(cacheKey);
  if (cached) return cached;

  const snapshot = await readSnapshot();
  const changes = snapshot.changes
    .filter((item) => inWindow(item.ts, input.start, input.end))
    .filter((item) => (input.service ? item.service === input.service : true))
    .sort((a, b) => toMs(b.ts) - toMs(a.ts));

  const result = {
    count: changes.length,
    changes
  };
  setCached(cacheKey, result);
  return result;
}

// Write path: report ids and timestamps are generated server-side
// so clients/tools cannot forge audit metadata.
export async function writeIncidentReport(
  report: Omit<IncidentReportRecord, "id" | "createdAt">
): Promise<IncidentReportRecord> {
  const target = await ensureReportStoreFile();
  const raw = await fs.readFile(target, "utf8");
  const store = JSON.parse(raw) as IncidentReportStore;
  const record: IncidentReportRecord = {
    ...report,
    id: uid("incident"),
    createdAt: new Date().toISOString()
  };
  store.reports.push(record);
  await fs.writeFile(target, JSON.stringify(store, null, 2), "utf8");
  return record;
}

export async function listIncidentReports(limit = 20) {
  const target = await ensureReportStoreFile();
  const raw = await fs.readFile(target, "utf8");
  const store = JSON.parse(raw) as IncidentReportStore;
  return store.reports.slice(-limit).reverse();
}

export async function appendAgentRunEvent(event: Omit<AgentRunEvent, "id" | "createdAt">) {
  const target = await ensureAgentRunStoreFile();
  const raw = await fs.readFile(target, "utf8");
  const store = JSON.parse(raw) as AgentRunStore;
  const record: AgentRunEvent = {
    ...event,
    id: uid("run"),
    createdAt: new Date().toISOString()
  };
  store.runs.push(record);
  await fs.writeFile(target, JSON.stringify(store, null, 2), "utf8");
  return record;
}

// Labeling is explicit human feedback used by replay evaluation metrics.
export async function writeIncidentLabel(input: {
  reportId: string;
  trueRootCause: string;
  notes?: string;
  tags?: string[];
}) {
  const reports = await listIncidentReports(10_000);
  const targetReport = reports.find((item) => item.id === input.reportId);
  if (!targetReport) {
    throw new Error(`Report not found: ${input.reportId}`);
  }

  const target = await ensureLabelStoreFile();
  const raw = await fs.readFile(target, "utf8");
  const store = JSON.parse(raw) as IncidentLabelStore;

  const label: IncidentLabel = {
    id: uid("label"),
    reportId: input.reportId,
    trueRootCause: input.trueRootCause.trim(),
    notes: input.notes?.trim() || undefined,
    tags: input.tags ?? [],
    createdAt: new Date().toISOString()
  };

  store.labels.push(label);
  await fs.writeFile(target, JSON.stringify(store, null, 2), "utf8");
  return label;
}

export async function listIncidentLabels(limit = 20) {
  const target = await ensureLabelStoreFile();
  const raw = await fs.readFile(target, "utf8");
  const store = JSON.parse(raw) as IncidentLabelStore;
  return store.labels.slice(-limit).reverse();
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function isMatch(rootCause: string, hypothesisTitle: string) {
  const a = normalize(rootCause);
  const b = normalize(hypothesisTitle);
  return a.includes(b) || b.includes(a);
}

function percentile(values: number[], p: number) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[index];
}

export async function evaluateIncidentReports(limit = 200): Promise<IncidentEvaluation> {
  const reports = await listIncidentReports(limit);
  const labels = await listIncidentLabels(10_000);
  const labelByReportId = new Map(labels.map((item) => [item.reportId, item]));

  let labeledCount = 0;
  let top1Hits = 0;
  let top3Hits = 0;
  let highConfidenceMistakes = 0;

  for (const report of reports) {
    const label = labelByReportId.get(report.id);
    if (!label) continue;
    labeledCount += 1;

    const top1 = report.hypotheses[0];
    const top3 = report.hypotheses.slice(0, 3);
    const top1Hit = top1 ? isMatch(label.trueRootCause, top1.title) : false;
    const top3Hit = top3.some((item) => isMatch(label.trueRootCause, item.title));

    if (top1Hit) top1Hits += 1;
    if (top3Hit) top3Hits += 1;
    if (!top3Hit && report.confidence === "high") {
      highConfidenceMistakes += 1;
    }
  }

  const safeDiv = (n: number, d: number) => (d === 0 ? 0 : Number((n / d).toFixed(4)));
  return {
    evaluatedReports: reports.length,
    labeledReports: labeledCount,
    unlabeledReports: reports.length - labeledCount,
    top1HitRate: safeDiv(top1Hits, labeledCount),
    top3HitRate: safeDiv(top3Hits, labeledCount),
    highConfidenceFalsePositiveRate: safeDiv(highConfidenceMistakes, labeledCount)
  };
}

export async function listAgentRuns(limit = 200) {
  const target = await ensureAgentRunStoreFile();
  const raw = await fs.readFile(target, "utf8");
  const store = JSON.parse(raw) as AgentRunStore;
  return store.runs.slice(-limit).reverse();
}

// Summarizes tool-level latency and error profile for quick performance diagnosis.
export async function summarizeAgentRuns(limit = 500): Promise<AgentRunMetricsReport> {
  const runs = await listAgentRuns(limit);
  const grouped = new Map<string, AgentRunEvent[]>();
  for (const run of runs) {
    const bucket = grouped.get(run.tool) ?? [];
    bucket.push(run);
    grouped.set(run.tool, bucket);
  }

  const byTool: ToolRunMetric[] = [];
  for (const [tool, items] of grouped.entries()) {
    const total = items.length;
    const ok = items.filter((item) => item.status === "ok").length;
    const error = total - ok;
    const durations = items
      .map((item) => item.durationMs)
      .filter((item): item is number => typeof item === "number" && item >= 0);
    const avgMs =
      durations.length === 0
        ? 0
        : Number((durations.reduce((sum, item) => sum + item, 0) / durations.length).toFixed(2));

    byTool.push({
      tool,
      total,
      ok,
      error,
      errorRate: Number((error / total).toFixed(4)),
      avgMs,
      p50Ms: percentile(durations, 50),
      p95Ms: percentile(durations, 95)
    });
  }

  byTool.sort((a, b) => b.total - a.total);
  return {
    generatedAt: new Date().toISOString(),
    totalRuns: runs.length,
    byTool
  };
}
