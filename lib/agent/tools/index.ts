import { indexFileTool, rememberTextTool, searchMemoryTool } from "./memory";
import { listFilesTool, readFileTool, writeFileTool } from "./filesystem";

export const agentTools = {
  list_files: listFilesTool,
  read_file: readFileTool,
  write_file: writeFileTool,
  remember_text: rememberTextTool,
  search_memory: searchMemoryTool,
  index_file_to_memory: indexFileTool
};

