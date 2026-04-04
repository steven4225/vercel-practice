import { indexFileTool, rememberTextTool, searchMemoryTool } from "./memory";
import {
  evaluateIncidentReportsTool,
  exportEvaluationReportTool,
  generateIncidentReportTool,
  labelIncidentReportTool,
  listAgentRunsTool,
  listIncidentLabelsTool,
  listIncidentReportsTool,
  listChangesTool,
  queryMetricsTool,
  searchLogsTool,
  summarizeAgentRunsTool,
  validateObservabilityDataTool
} from "./ops-strategy";
import { todoPlanTool } from "./todo";
import { listFilesTool, readFileTool, writeFileTool } from "./filesystem";

// Tool registry:
// - key: tool name exposed to model tool-calling.
// - value: concrete executor from tool modules.
// Keep this file thin; implement new tools in isolated modules first, then register here.
export const agentTools = {
  list_files: listFilesTool,
  read_file: readFileTool,
  write_file: writeFileTool,
  remember_text: rememberTextTool,
  search_memory: searchMemoryTool,
  index_file_to_memory: indexFileTool,
  todo_plan: todoPlanTool,
  validate_observability_data: validateObservabilityDataTool,
  query_metrics: queryMetricsTool,
  search_logs: searchLogsTool,
  list_changes: listChangesTool,
  generate_incident_report: generateIncidentReportTool,
  list_incident_reports: listIncidentReportsTool,
  label_incident_report: labelIncidentReportTool,
  list_incident_labels: listIncidentLabelsTool,
  evaluate_incident_reports: evaluateIncidentReportsTool,
  list_agent_runs: listAgentRunsTool,
  summarize_agent_runs: summarizeAgentRunsTool,
  export_evaluation_report: exportEvaluationReportTool
};

