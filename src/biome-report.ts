import { record } from "./validation.js";
import type { LintMessage, ParsedReport } from "./report-types.js";
import { fileFor } from "./report-types.js";

function position(value: unknown, label: string): { line: number; column: number } {
  const input = record(value, label);
  for (const field of ["line", "column"] as const) {
    if (!Number.isSafeInteger(input[field]) || Number(input[field]) < 0) {
      throw new Error(`Invalid ${field} in ${label}`);
    }
  }
  return { line: input.line as number, column: input.column as number };
}

function severity(value: unknown, label: string): 1 | 2 {
  if (value === "error" || value === "fatal") return 2;
  if (value === "warning" || value === "info" || value === "hint") return 1;
  throw new Error(`Invalid severity in ${label}`);
}

export function parseBiomeReports(reports: unknown, options: { root?: string } = {}): ParsedReport {
  const report = record(reports, "Biome JSON report");
  if (!Array.isArray(report.diagnostics)) throw new Error("Biome report must contain a diagnostics array");
  const summary = record(report.summary, "Biome report summary");
  let scannedFiles = 0;
  for (const field of ["changed", "unchanged", "matches"] as const) {
    const value = summary[field];
    if (!Number.isSafeInteger(value) || Number(value) < 0) throw new Error(`Invalid ${field} in Biome report summary`);
    scannedFiles += Number(value);
  }
  if (!Number.isSafeInteger(scannedFiles)) throw new Error("Invalid file count in Biome report summary");

  const root = options.root ?? process.cwd();
  const files = new Map<string, ReturnType<typeof fileFor>>();
  report.diagnostics.forEach((value, index) => {
    const label = `Biome diagnostic ${index}`;
    const diagnostic = record(value, label);
    if (typeof diagnostic.message !== "string") throw new Error(`${label} must have a message`);
    const location = record(diagnostic.location, `${label} location`);
    if (typeof location.path !== "string" || !location.path.trim()) throw new Error(`${label} must have a location path`);
    const start = position(location.start, `${label} start`);
    const category = diagnostic.category === undefined || diagnostic.category === null
      ? null
      : typeof diagnostic.category === "string" && diagnostic.category.trim()
        ? diagnostic.category
        : (() => { throw new Error(`Invalid category in ${label}`); })();
    const message: LintMessage = {
      ruleId: category,
      severity: severity(diagnostic.severity, label),
      message: diagnostic.message,
      line: start.line,
      column: start.column,
    };
    fileFor(files, root, location.path).messages.push(message);
  });

  return { files: [...files.values()], scannedFiles: Math.max(scannedFiles, files.size) };
}
