import { record } from "./validation.js";
import type { LintMessage, ParsedReport } from "./report-types.js";
import { fileFor } from "./report-types.js";

function severity(value: unknown, label: string): 1 | 2 {
  if (value === "error") return 2;
  if (value === "warning" || value === "advice") return 1;
  throw new Error(`Invalid severity in ${label}`);
}

function location(value: unknown, label: string): { line?: number; column?: number } {
  if (value === undefined) return {};
  const labels = Array.isArray(value) ? value : [value];
  const first: unknown = labels[0];
  if (first === undefined) return {};
  const labelValue = record(first, `${label} label`);
  if (labelValue.span === undefined) return {};
  const span = record(labelValue.span, `${label} label span`);
  const result: { line?: number; column?: number } = {};
  for (const field of ["line", "column"] as const) {
    if (span[field] !== undefined) {
      if (!Number.isSafeInteger(span[field]) || Number(span[field]) < 0) {
        throw new Error(`Invalid ${field} in ${label}`);
      }
      result[field] = span[field] as number;
    }
  }
  return result;
}

export function parseOxlintReports(reports: unknown, options: { root?: string } = {}): ParsedReport {
  const report = record(reports, "Oxlint JSON report");
  if (!Array.isArray(report.diagnostics)) throw new Error("Oxlint report must contain a diagnostics array");
  if (!Number.isSafeInteger(report.number_of_files) || Number(report.number_of_files) < 0) {
    throw new Error("Oxlint report must contain a non-negative number_of_files");
  }

  const root = options.root ?? process.cwd();
  const files = new Map<string, ReturnType<typeof fileFor>>();
  report.diagnostics.forEach((value, index) => {
    const label = `Oxlint diagnostic ${index}`;
    const diagnostic = record(value, label);
    if (typeof diagnostic.message !== "string") throw new Error(`${label} must have a message`);
    if (diagnostic.code !== undefined && diagnostic.code !== null && typeof diagnostic.code !== "string") {
      throw new Error(`Invalid code in ${label}`);
    }
    if (typeof diagnostic.filename !== "string" || !diagnostic.filename.trim()) {
      throw new Error(`${label} must have a filename`);
    }
    const message: LintMessage = {
      ruleId: typeof diagnostic.code === "string" ? diagnostic.code : null,
      severity: severity(diagnostic.severity, label),
      message: diagnostic.message,
      ...location(diagnostic.labels, label),
    };
    fileFor(files, root, diagnostic.filename).messages.push(message);
  });

  return { files: [...files.values()], scannedFiles: Number(report.number_of_files) };
}
