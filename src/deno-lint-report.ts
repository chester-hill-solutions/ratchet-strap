import { fileURLToPath } from "node:url";
import { record } from "./validation.js";
import type { LintMessage, ParsedReport } from "./report-types.js";
import { fileFor } from "./report-types.js";

function pathFrom(value: string): string {
  return value.startsWith("file://") ? fileURLToPath(value) : value;
}

export function parseDenoLintReports(reports: unknown, options: { root?: string } = {}): ParsedReport {
  const report = record(reports, "Deno lint JSON report");
  if (report.version !== 1) throw new Error("Deno lint report must have version 1");
  if (!Array.isArray(report.diagnostics)) throw new Error("Deno lint report must contain a diagnostics array");
  if (!Array.isArray(report.errors)) throw new Error("Deno lint report must contain an errors array");

  const root = options.root ?? process.cwd();
  const files = new Map<string, ReturnType<typeof fileFor>>();
  report.diagnostics.forEach((value, index) => {
    const label = `Deno lint diagnostic ${index}`;
    const diagnostic = record(value, label);
    if (typeof diagnostic.filename !== "string" || !diagnostic.filename.trim()) throw new Error(`${label} must have a filename`);
    if (typeof diagnostic.message !== "string") throw new Error(`${label} must have a message`);
    if (typeof diagnostic.code !== "string" || !diagnostic.code.trim()) throw new Error(`${label} must have a code`);
    const range = record(diagnostic.range, `${label} range`);
    const start = record(range.start, `${label} start`);
    for (const field of ["line", "col"] as const) {
      if (!Number.isSafeInteger(start[field]) || Number(start[field]) < 0) {
        throw new Error(`Invalid ${field} in ${label}`);
      }
    }
    const message: LintMessage = {
      ruleId: diagnostic.code,
      severity: 1,
      message: diagnostic.message,
      line: start.line as number,
      column: start.col as number,
    };
    fileFor(files, root, pathFrom(diagnostic.filename)).messages.push(message);
  });
  report.errors.forEach((value, index) => {
    const label = `Deno lint error ${index}`;
    const error = record(value, label);
    if (typeof error.file_path !== "string" || !error.file_path.trim()) throw new Error(`${label} must have a file_path`);
    if (typeof error.message !== "string") throw new Error(`${label} must have a message`);
    const message: LintMessage = {
      ruleId: null,
      severity: 2,
      message: error.message,
    };
    fileFor(files, root, pathFrom(error.file_path)).messages.push(message);
  });

  return { files: [...files.values()], scannedFiles: Math.max(1, files.size) };
}
