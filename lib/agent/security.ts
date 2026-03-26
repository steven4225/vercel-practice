import path from "node:path";

const WORKSPACE_ROOT = process.cwd();

export function getWorkspaceRoot() {
  return WORKSPACE_ROOT;
}

export function safePath(inputPath: string) {
  const resolved = path.resolve(WORKSPACE_ROOT, inputPath);
  if (!resolved.startsWith(WORKSPACE_ROOT)) {
    throw new Error(`Path escapes workspace: ${inputPath}`);
  }
  return resolved;
}

