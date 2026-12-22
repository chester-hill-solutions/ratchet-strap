import { describe, expect, test } from "bun:test";
import { emptyBaseline } from "./commands.js";
import { parseBiomeReports } from "./biome-report.js";
import { parseDenoLintReports } from "./deno-lint-report.js";
import { parseOxlintReports } from "./oxlint-report.js";
import { checkBaseline, observeBaseline, parseRatchetBaseline } from "./product.js";
import { getProfile } from "./profiles.js";

const biomeReport = (diagnostics: unknown[], summary: Record<string, number> = { changed: 0, unchanged: 1, matches: 0 }) => ({
  summary: {
    changed: 0, unchanged: 1, matches: 0, duration: 1, errors: 0, warnings: 0, infos: 0,
    skipped: 0, suggestedFixesSkipped: 0, diagnosticsNotPrinted: 0, scannerDuration: 1,
    ...summary,
  },
  diagnostics,
  command: "lint",
});

const biomeWarning = {
  severity: "warning",
  message: "Using == may be unsafe if you are relying on type coercion.",
  category: "lint/suspicious/noDoubleEquals",
  location: { path: "src/a.ts", start: { line: 3, column: 5 }, end: { line: 3, column: 7 } },
  advices: [],
};

const oxlintReport = (diagnostics: unknown[], number_of_files = 1) => ({
  diagnostics,
  number_of_files,
  number_of_rules: 96,
  threads_count: 8,
  start_time: 0.01,
});

const oxlintWarning = {
  message: "`debugger` statement is not allowed",
  code: "eslint(no-debugger)",
  severity: "warning",
  url: "https://oxc.rs/docs/guide/usage/linter/rules/eslint/no-debugger.html",
  help: "Remove the debugger statement",
  filename: "src/a.js",
  labels: [{ label: "here", span: { offset: 34, length: 9, line: 2, column: 17 } }],
};

const denoReport = (
  diagnostics: unknown[] = [],
  errors: unknown[] = [],
  checked_files: string[] = [],
) => ({ version: 1, diagnostics, errors, checked_files });

const denoWarning = {
  filename: "file:///repo/src/a.ts",
  range: { start: { line: 1, col: 6, bytePos: 6 }, end: { line: 1, col: 12, bytePos: 12 } },
  message: "`unused` is never used",
  code: "no-unused-vars",
  hint: "If this is intentional, prefix it with an underscore like `_unused`",
};

describe("Biome reports", () => {
  test("parse lint diagnostics, group by file, and keep the summary file count", () => {
    const parsed = parseBiomeReports(biomeReport([
      biomeWarning,
      {
        severity: "info", message: "deprecated", category: "deserialize",
        location: { path: "biome.json", start: { line: 1, column: 1 }, end: { line: 1, column: 2 } },
        advices: [],
      },
    ], { changed: 0, unchanged: 4, matches: 1 }), { root: "/repo" });
    expect(parsed.scannedFiles).toBe(5);
    expect(parsed.files.map((file) => [file.displayPath, file.messages.map((message) => [message.ruleId, message.severity])])).toEqual([
      ["src/a.ts", [["lint/suspicious/noDoubleEquals", 1]]],
      ["biome.json", [["deserialize", 1]]],
    ]);
    expect(parsed.files[0]?.messages[0]).toMatchObject({ line: 3, column: 5 });
  });

  test("tracked Biome diagnostics match by category identity; new identities and hard errors fail", () => {
    const baseline = parseRatchetBaseline({
      schemaVersion: 2, mode: "identities", adapter: "biome-identities@1",
      identities: {
        "lint/suspicious/noDoubleEquals": [
          "src/a.ts:lint/suspicious/noDoubleEquals:Using == may be unsafe if you are relying on type coercion.#1",
        ],
      },
    });
    expect(checkBaseline(baseline, observeBaseline(baseline, biomeReport([biomeWarning]), "/repo")).ok).toBe(true);

    const added = observeBaseline(baseline, biomeReport([{ ...biomeWarning, location: { ...biomeWarning.location, path: "src/b.ts" } }]), "/repo");
    const addedResult = checkBaseline(baseline, added);
    expect(addedResult.ok).toBe(false);
    expect(addedResult.mode === "identities" && addedResult.added["lint/suspicious/noDoubleEquals"]).toEqual([
      "src/b.ts:lint/suspicious/noDoubleEquals:Using == may be unsafe if you are relying on type coercion.#1",
    ]);

    const hardError = observeBaseline(baseline, biomeReport([{
      ...biomeWarning, severity: "error", category: "lint/suspicious/noDebugger",
      message: "This is an unexpected use of the debugger statement.",
    }]), "/repo");
    const errorResult = checkBaseline(baseline, hardError);
    expect(errorResult.ok).toBe(false);
    expect(errorResult.errors.map((error) => error.ruleId)).toEqual(["lint/suspicious/noDebugger"]);
  });

  test("rejects malformed Biome reports and unknown severities", () => {
    expect(() => parseBiomeReports({ diagnostics: [] })).toThrow("summary");
    expect(() => parseBiomeReports({ summary: { changed: 0, unchanged: 1, matches: 0 }, diagnostics: [{ ...biomeWarning, severity: "critical" }] })).toThrow("severity");
    expect(() => parseBiomeReports(biomeReport([{ ...biomeWarning, location: undefined }]))).toThrow("location");
  });
});

describe("Oxlint reports", () => {
  test("parse ESLint-compatible codes and map advice to a warning", () => {
    const parsed = parseOxlintReports(oxlintReport([
      oxlintWarning,
      {
        message: "Unexpected any", code: "typescript(no-explicit-any)", severity: "error", filename: "src/b.ts",
      },
      {
        message: "Consider this", code: "eslint(no-unused-vars)", severity: "advice", filename: "src/a.js", labels: [],
      },
    ], 3), { root: "/repo" });
    expect(parsed.scannedFiles).toBe(3);
    expect(parsed.files.map((file) => file.displayPath)).toEqual(["src/a.js", "src/b.ts"]);
    expect(parsed.files[0]?.messages.map((message) => [message.ruleId, message.severity, message.line, message.column])).toEqual([
      ["eslint(no-debugger)", 1, 2, 17],
      ["eslint(no-unused-vars)", 1, undefined, undefined],
    ]);
    expect(parsed.files[1]?.messages[0]?.severity).toBe(2);
  });

  test("tracked Oxlint diagnostics match by code identity and zero-file scans remain empty", () => {
    const baseline = parseRatchetBaseline({
      schemaVersion: 2, mode: "identities", adapter: "oxlint-identities@1",
      identities: { "eslint(no-debugger)": ["src/a.js:eslint(no-debugger):`debugger` statement is not allowed#1"] },
    });
    expect(checkBaseline(baseline, observeBaseline(baseline, oxlintReport([oxlintWarning]), "/repo")).ok).toBe(true);
    expect(() => checkBaseline(baseline, observeBaseline(baseline, oxlintReport([], 0), "/repo"))).toThrow("non-empty scan");
  });

  test("rejects malformed Oxlint reports and unknown severities", () => {
    expect(() => parseOxlintReports({ diagnostics: [] })).toThrow("number_of_files");
    expect(() => parseOxlintReports(oxlintReport([{ ...oxlintWarning, severity: "fatal" }]))).toThrow("severity");
  });
});

describe("Deno lint reports", () => {
  test("parse file URLs, diagnostics, and syntax errors", () => {
    const parsed = parseDenoLintReports(denoReport(
      [denoWarning],
      [{ file_path: "/repo/src/broken.ts", message: "SyntaxError: Expression expected" }],
      ["/repo/src/a.ts"],
    ), { root: "/repo" });
    expect(parsed.scannedFiles).toBe(2);
    expect(parsed.files.map((file) => [file.displayPath, file.messages.map((message) => [message.ruleId, message.severity, message.line, message.column])])).toEqual([
      ["src/a.ts", [["no-unused-vars", 1, 1, 6]]],
      ["src/broken.ts", [[null, 2, undefined, undefined]]],
    ]);
  });

  test("a clean Deno report is a valid one-file scan and tracked identities still ratchet", () => {
    const baseline = parseRatchetBaseline({
      schemaVersion: 2, mode: "identities", adapter: "deno-lint-identities@1",
      identities: { "no-unused-vars": ["src/a.ts:no-unused-vars:`unused` is never used#1"] },
    });
    expect(checkBaseline(baseline, observeBaseline(baseline, denoReport([denoWarning]), "/repo")).ok).toBe(true);
    const clean = observeBaseline(baseline, denoReport(), "/repo");
    expect(clean.files).toBe(1);
    const result = checkBaseline(baseline, clean);
    expect(result.ok).toBe(false);
    expect(result.mode === "identities" && result.stale["no-unused-vars"]).toHaveLength(1);
  });

  test("syntax errors are hard errors and malformed reports are rejected", () => {
    const baseline = parseRatchetBaseline({
      schemaVersion: 2, mode: "identities", adapter: "deno-lint-identities@1",
      identities: { "no-unused-vars": [] },
    });
    const observed = observeBaseline(baseline, denoReport([], [{ file_path: "/repo/a.ts", message: "SyntaxError" }]), "/repo");
    expect(checkBaseline(baseline, observed).ok).toBe(false);
    expect(observed.errors).toHaveLength(1);
    expect(() => parseDenoLintReports({ ...denoReport(), version: 2 })).toThrow("version 1");
  });
});

describe("linter profiles", () => {
  for (const [id, tool, adapter, report] of [
    ["eslint@1", "eslint", "eslint-identities@1", "eslint-report.json"],
    ["biome@1", "biome", "biome-identities@1", "biome-report.json"],
    ["oxlint@1", "oxlint", "oxlint-identities@1", "oxlint-report.json"],
    ["deno-lint@1", "deno-lint", "deno-lint-identities@1", "deno-lint-report.json"],
  ] as const) {
    test(`${id} initializes an identity baseline for ${tool}`, () => {
      const profile = getProfile(id);
      expect(profile.tool).toBe(tool);
      expect(profile.report).toBe(report);
      const baseline = emptyBaseline(["rule"], id);
      expect(baseline.schemaVersion).toBe(2);
      expect(baseline.adapter).toBe(adapter);
      expect(baseline.schemaVersion === 2 ? baseline.profileId : "wrong-mode").toBe(id === "eslint@1" ? undefined : id);
    });
  }
});
