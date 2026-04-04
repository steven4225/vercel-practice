import path from "node:path";

const WORKSPACE_ROOT = process.cwd();

export function getWorkspaceRoot() {
  return WORKSPACE_ROOT;
}

// 关键安全边界：
// 所有文件工具都必须先经过 safePath，防止 ../../ 越界访问。
export function safePath(inputPath: string) {
  const resolved = path.resolve(WORKSPACE_ROOT, inputPath);
  if (!resolved.startsWith(WORKSPACE_ROOT)) {
    throw new Error(`Path escapes workspace: ${inputPath}`);
  }
  return resolved;
}
