import { promises as fs } from "node:fs";
import path from "node:path";
import { safePath } from "../security";
import {
  evaluateIncidentReports,
  listIncidentLabels,
  listIncidentReports,
  summarizeAgentRuns
} from "./store";

type ExportEvaluationReportInput = {
  limit?: number;
  outputPath?: string;
  title?: string;
};

type ExportEvaluationReportResult = {
  outputPath: string;
  evaluatedReports: number;
  labeledReports: number;
  toolCount: number;
};

function mdTable(headers: string[], rows: string[][]) {
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${row.join(" | ")} |`).join("\n");
  return [head, sep, body].filter(Boolean).join("\n");
}

// Export one markdown report that combines replay quality and runtime latency profile.
export async function exportEvaluationReport(
  input: ExportEvaluationReportInput = {}
): Promise<ExportEvaluationReportResult> {
  const limit = input.limit ?? 200;
  const outputPath = input.outputPath ?? "docs/ops-evaluation-latest.md";
  const title = input.title ?? "Ops Strategy Agent Evaluation Report";

  const [evaluation, runSummary, reports, labels] = await Promise.all([
    evaluateIncidentReports(limit),
    summarizeAgentRuns(Math.max(limit, 200)),
    listIncidentReports(Math.min(limit, 50)),
    listIncidentLabels(Math.min(limit, 50))
  ]);

  const reportRows = reports.slice(0, 10).map((item) => [
    item.id,
    item.confidence,
    item.hypotheses[0]?.title ?? "(none)",
    item.createdAt
  ]);

  const labelRows = labels.slice(0, 10).map((item) => [
    item.id,
    item.reportId,
    item.trueRootCause,
    item.createdAt
  ]);

  const toolRows = runSummary.byTool.map((item) => [
    item.tool,
    String(item.total),
    String(item.ok),
    String(item.error),
    String(item.errorRate),
    String(item.avgMs),
    String(item.p50Ms),
    String(item.p95Ms)
  ]);

  const markdown = [
    `# ${title}`,
    "",
    `- Generated At: ${new Date().toISOString()}`,
    `- Evaluated Limit: ${limit}`,
    "",
    "## Replay Metrics",
    `- evaluatedReports: ${evaluation.evaluatedReports}`,
    `- labeledReports: ${evaluation.labeledReports}`,
    `- unlabeledReports: ${evaluation.unlabeledReports}`,
    `- top1HitRate: ${evaluation.top1HitRate}`,
    `- top3HitRate: ${evaluation.top3HitRate}`,
    `- highConfidenceFalsePositiveRate: ${evaluation.highConfidenceFalsePositiveRate}`,
    "",
    "## Tool Runtime Summary",
    toolRows.length > 0
      ? mdTable(
          ["tool", "total", "ok", "error", "errorRate", "avgMs", "p50Ms", "p95Ms"],
          toolRows
        )
      : "_No tool runs found_",
    "",
    "## Recent Incident Reports (Top 10)",
    reportRows.length > 0
      ? mdTable(["reportId", "confidence", "top1Hypothesis", "createdAt"], reportRows)
      : "_No incident reports found_",
    "",
    "## Recent Incident Labels (Top 10)",
    labelRows.length > 0
      ? mdTable(["labelId", "reportId", "trueRootCause", "createdAt"], labelRows)
      : "_No incident labels found_",
    ""
  ].join("\n");

  const target = safePath(outputPath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, markdown, "utf8");

  return {
    outputPath,
    evaluatedReports: evaluation.evaluatedReports,
    labeledReports: evaluation.labeledReports,
    toolCount: runSummary.byTool.length
  };
}

