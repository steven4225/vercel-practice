import { tool } from "ai";
import { z } from "zod";
import { AGENT_CONFIG } from "../config";
import { exportEvaluationReport } from "../ops/report-export";
import {
  appendAgentRunEvent,
  evaluateIncidentReports,
  listAgentRuns,
  listIncidentReports,
  listIncidentLabels,
  listChangesWindow,
  queryMetricWindow,
  searchLogsWindow,
  summarizeAgentRuns,
  validateObservabilityData,
  writeIncidentLabel,
  writeIncidentReport
} from "../ops/store";

const isoTime = z.string().datetime({ offset: true });

const confidenceSchema = z.enum(["low", "medium", "high"]);

function validateWindow(start: string, end: string) {
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    throw new Error("Invalid time window: start/end must be valid ISO timestamps.");
  }
  if (endMs <= startMs) {
    throw new Error("Invalid time window: end must be later than start.");
  }
  const maxWindowMs = AGENT_CONFIG.opsMaxWindowHours * 60 * 60 * 1000;
  if (endMs - startMs > maxWindowMs) {
    throw new Error(
      `Time window too large. Max allowed is ${AGENT_CONFIG.opsMaxWindowHours} hours.`
    );
  }
}

// Shared wrapper to guarantee every tool call is captured in agent-runs audit log.
async function withAudit<T>(input: {
  tool: string;
  inputSummary: string;
  run: () => Promise<T>;
}) {
  const startedAt = Date.now();
  try {
    const result = await input.run();
    await appendAgentRunEvent({
      tool: input.tool,
      status: "ok",
      inputSummary: input.inputSummary,
      outputSummary: JSON.stringify(result).slice(0, 400),
      durationMs: Date.now() - startedAt
    });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    await appendAgentRunEvent({
      tool: input.tool,
      status: "error",
      inputSummary: input.inputSummary,
      error: message,
      durationMs: Date.now() - startedAt
    });
    throw error;
  }
}

export const queryMetricsTool = tool({
  description:
    "Query metric points in a time window for one service. Returns summary and sampled points.",
  parameters: z.object({
    metric: z.string().min(1),
    service: z.string().min(1),
    start: isoTime,
    end: isoTime
  }),
  execute: async ({ metric, service, start, end }) => {
    validateWindow(start, end);
    return withAudit({
      tool: "query_metrics",
      inputSummary: `${service}:${metric} ${start}..${end}`,
      run: () => queryMetricWindow({ metric, service, start, end })
    });
  }
});

export const validateObservabilityDataTool = tool({
  description:
    "Validate observability snapshot integrity (timestamps, required fields, ordering) before diagnosis.",
  parameters: z.object({}),
  execute: async () => {
    return withAudit({
      tool: "validate_observability_data",
      inputSummary: "snapshot integrity check",
      run: () => validateObservabilityData()
    });
  }
});

export const searchLogsTool = tool({
  description:
    "Search logs in a time window by service/level/keyword to collect incident evidence.",
  parameters: z.object({
    service: z.string().optional(),
    level: z.enum(["info", "warn", "error"]).optional(),
    keyword: z.string().optional(),
    start: isoTime,
    end: isoTime,
    limit: z.number().int().positive().max(200).default(50)
  }),
  execute: async ({ service, level, keyword, start, end, limit }) => {
    validateWindow(start, end);
    return withAudit({
      tool: "search_logs",
      inputSummary: `${service ?? "all"} ${level ?? "all"} ${keyword ?? ""} ${start}..${end} limit=${limit}`,
      run: () =>
        searchLogsWindow({
          service,
          level,
          keyword,
          start,
          end,
          limit
        })
    });
  }
});

export const listChangesTool = tool({
  description:
    "List deploy/config/experiment events in a time window for timeline correlation.",
  parameters: z.object({
    service: z.string().optional(),
    start: isoTime,
    end: isoTime
  }),
  execute: async ({ service, start, end }) => {
    validateWindow(start, end);
    return withAudit({
      tool: "list_changes",
      inputSummary: `${service ?? "all"} ${start}..${end}`,
      run: () => listChangesWindow({ service, start, end })
    });
  }
});

export const generateIncidentReportTool = tool({
  description:
    "Persist a structured incident report. Every hypothesis must be backed by metric/log/change evidence.",
  parameters: z.object({
    symptom: z.string().min(1),
    windowStart: isoTime,
    windowEnd: isoTime,
    hypotheses: z
      .array(
        z.object({
          id: z.string().min(1),
          title: z.string().min(1),
          confidence: confidenceSchema,
          rationale: z.string().min(1)
        })
      )
      .min(1)
      .max(5),
    evidence: z
      .array(
        z.object({
          type: z.enum(["metric", "log", "change"]),
          detail: z.string().min(1),
          refs: z.array(z.string().min(1)).min(1).max(10),
          hypothesisIds: z.array(z.string().min(1)).min(1).max(5)
        })
      )
      .min(1)
      .max(20),
    confidence: confidenceSchema,
    mitigations: z.array(z.string().min(1)).min(1).max(10),
    verificationSteps: z.array(z.string().min(1)).min(1).max(10)
  }),
  execute: async ({
    symptom,
    windowStart,
    windowEnd,
    hypotheses,
    evidence,
    confidence,
    mitigations,
    verificationSteps
  }) => {
    validateWindow(windowStart, windowEnd);
    return withAudit({
      tool: "generate_incident_report",
      inputSummary: `${windowStart}..${windowEnd} symptom=${symptom.slice(0, 80)}`,
      run: async () => {
        const hypothesisIds = new Set(hypotheses.map((item) => item.id));
        if (hypothesisIds.size !== hypotheses.length) {
          throw new Error("Each hypothesis id must be unique.");
        }

        for (const item of evidence) {
          for (const hypothesisId of item.hypothesisIds) {
            if (!hypothesisIds.has(hypothesisId)) {
              throw new Error(`Evidence references unknown hypothesis id: ${hypothesisId}`);
            }
          }
        }

        for (const hypothesis of hypotheses) {
          const covered = evidence.some((item) => item.hypothesisIds.includes(hypothesis.id));
          if (!covered) {
            throw new Error(`Hypothesis ${hypothesis.id} has no evidence mapping.`);
          }
        }

        const report = await writeIncidentReport({
          symptom,
          windowStart,
          windowEnd,
          hypotheses,
          evidence,
          confidence,
          mitigations,
          verificationSteps
        });

        return {
          saved: true,
          reportId: report.id,
          createdAt: report.createdAt,
          confidence: report.confidence
        };
      }
    });
  }
});

export const listIncidentReportsTool = tool({
  description: "List recent incident reports for replay and review.",
  parameters: z.object({
    limit: z.number().int().positive().max(100).default(20)
  }),
  execute: async ({ limit }) => {
    return withAudit({
      tool: "list_incident_reports",
      inputSummary: `limit=${limit}`,
      run: async () => {
        const reports = await listIncidentReports(limit);
        return {
          count: reports.length,
          reports
        };
      }
    });
  }
});

export const labelIncidentReportTool = tool({
  description:
    "Attach human ground-truth root cause label to one incident report for replay evaluation.",
  parameters: z.object({
    reportId: z.string().min(1),
    trueRootCause: z.string().min(1),
    notes: z.string().optional(),
    tags: z.array(z.string().min(1)).max(10).default([])
  }),
  execute: async ({ reportId, trueRootCause, notes, tags }) => {
    return withAudit({
      tool: "label_incident_report",
      inputSummary: `${reportId} rootCause=${trueRootCause.slice(0, 80)}`,
      run: async () => {
        const label = await writeIncidentLabel({
          reportId,
          trueRootCause,
          notes,
          tags
        });
        return {
          saved: true,
          label
        };
      }
    });
  }
});

export const listIncidentLabelsTool = tool({
  description: "List latest incident labels created by human reviewers.",
  parameters: z.object({
    limit: z.number().int().positive().max(200).default(20)
  }),
  execute: async ({ limit }) => {
    return withAudit({
      tool: "list_incident_labels",
      inputSummary: `limit=${limit}`,
      run: async () => {
        const labels = await listIncidentLabels(limit);
        return {
          count: labels.length,
          labels
        };
      }
    });
  }
});

export const evaluateIncidentReportsTool = tool({
  description:
    "Run replay evaluation against labeled incident reports and return hit-rate metrics.",
  parameters: z.object({
    limit: z.number().int().positive().max(1000).default(200)
  }),
  execute: async ({ limit }) => {
    return withAudit({
      tool: "evaluate_incident_reports",
      inputSummary: `limit=${limit}`,
      run: () => evaluateIncidentReports(limit)
    });
  }
});

export const listAgentRunsTool = tool({
  description: "List recent audited tool runs with status and duration.",
  parameters: z.object({
    limit: z.number().int().positive().max(1000).default(100)
  }),
  execute: async ({ limit }) => {
    return withAudit({
      tool: "list_agent_runs",
      inputSummary: `limit=${limit}`,
      run: async () => {
        const runs = await listAgentRuns(limit);
        return {
          count: runs.length,
          runs
        };
      }
    });
  }
});

export const summarizeAgentRunsTool = tool({
  description: "Summarize tool latency/error metrics (avg/p50/p95) from audited runs.",
  parameters: z.object({
    limit: z.number().int().positive().max(5000).default(500)
  }),
  execute: async ({ limit }) => {
    return withAudit({
      tool: "summarize_agent_runs",
      inputSummary: `limit=${limit}`,
      run: () => summarizeAgentRuns(limit)
    });
  }
});

export const exportEvaluationReportTool = tool({
  description:
    "Export a markdown evaluation report combining replay metrics and runtime latency summary.",
  parameters: z.object({
    limit: z.number().int().positive().max(5000).default(200),
    outputPath: z.string().default("docs/ops-evaluation-latest.md"),
    title: z.string().default("Ops Strategy Agent Evaluation Report")
  }),
  execute: async ({ limit, outputPath, title }) => {
    return withAudit({
      tool: "export_evaluation_report",
      inputSummary: `limit=${limit} output=${outputPath}`,
      run: () => exportEvaluationReport({ limit, outputPath, title })
    });
  }
});
