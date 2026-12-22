import { relative, resolve } from "node:path";

export interface LintMessage {
  ruleId: string | null;
  severity: 1 | 2;
  message: string;
  line?: number;
  column?: number;
}

export interface LintFile {
  filePath: string;
  displayPath: string;
  messages: LintMessage[];
  suppressedMessages: LintMessage[];
}

export interface ParsedReport {
  files: LintFile[];
  scannedFiles: number;
}

export function displayPath(root: string, filePath: string): string {
  const absoluteRoot = resolve(root);
  return relative(absoluteRoot, resolve(absoluteRoot, filePath)).replaceAll("\\", "/");
}

export function fileFor(files: Map<string, LintFile>, root: string, filePath: string): LintFile {
  const absolute = resolve(root, filePath);
  const existing = files.get(absolute);
  if (existing) return existing;
  const file: LintFile = {
    filePath,
    displayPath: displayPath(root, absolute),
    messages: [],
    suppressedMessages: [],
  };
  files.set(absolute, file);
  return file;
}
