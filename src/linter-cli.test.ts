import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cliPath = fileURLToPath(new URL("./cli.ts", import.meta.url));
let root: string;

function run(...args: string[]) {
  return spawnSync(process.execPath, [cliPath, ...args, "--root", root], { encoding: "utf8" });
}

const biomeWarning = (file = "src/a.ts") => ({
  severity: "warning",
  message: "This is an unexpected use of the debugger statement.",
  category: "lint/suspicious/noDebugger",
  location: { path: file, start: { line: 2, column: 3 }, end: { line: 2, column: 12 } },
  advices: [],
});

const biomeReport = (diagnostics: unknown[]) => ({
  summary: {
    changed: 0, unchanged: 1, matches: 0, duration: 1, errors: 0, warnings: diagnostics.length,
    infos: 0, skipped: 0, suggestedFixesSkipped: 0, diagnosticsNotPrinted: 0, scannerDuration: 1,
  },
  diagnostics,
  command: "lint",
});

const oxlintReport = (diagnostics: unknown[]) => ({
  diagnostics,
  number_of_files: 1,
  number_of_rules: 96,
  threads_count: 8,
  start_time: 0.01,
});

const denoReport = (diagnostics: unknown[]) => ({
  version: 1,
  diagnostics,
  errors: [],
  checked_files: ["/repo/src/a.ts"],
});

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "ratchet-linter-cli-"));
  writeFileSync(join(root, "package.json"), "{}\n");
  writeFileSync(join(root, "src.ts"), "export {};\n");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("alternative linter CLI reports", () => {
  test("Biome init/check uses the biome-identities adapter and the profile default report", () => {
    writeFileSync(join(root, "biome-report.json"), JSON.stringify(biomeReport([biomeWarning()])));
    const init = run("init", "--profile", "biome@1", "--rules", "lint/suspicious/noDebugger");
    expect(init.status).toBe(0);
    const baseline = JSON.parse(readFileSync(join(root, ".ratchet-strap.json"), "utf8"));
    expect(baseline.adapter).toBe("biome-identities@1");
    expect(baseline.profileId).toBe("biome@1");
    expect(baseline.identities["lint/suspicious/noDebugger"]).toHaveLength(1);

    expect(run("check").status).toBe(0);
    writeFileSync(join(root, "biome-report.json"), JSON.stringify(biomeReport([biomeWarning("src/b.ts")])));
    const changed = run("check");
    expect(changed.status).toBe(1);
    expect(JSON.parse(changed.stdout).added["lint/suspicious/noDebugger"]).toHaveLength(1);
  });

  test("Oxlint init records its native code as the rule id", () => {
    writeFileSync(join(root, "oxlint-report.json"), JSON.stringify(oxlintReport([{
      message: "`debugger` statement is not allowed", code: "eslint(no-debugger)", severity: "warning",
      filename: "src/a.js", labels: [{ span: { offset: 1, length: 2, line: 1, column: 1 } }],
    }])));
    const init = run("init", "--profile", "oxlint@1", "--rules", "eslint(no-debugger)", "--report", "oxlint-report.json");
    expect(init.status).toBe(0);
    const baseline = JSON.parse(readFileSync(join(root, ".ratchet-strap.json"), "utf8"));
    expect(baseline.adapter).toBe("oxlint-identities@1");
    expect(baseline.identities["eslint(no-debugger)"]).toEqual([
      "src/a.js:eslint(no-debugger):`debugger` statement is not allowed#1",
    ]);
  });

  test("Deno lint init and check round-trip a report", () => {
    const diagnostic = {
      filename: "file://" + join(root, "src.ts"),
      range: { start: { line: 1, col: 1, bytePos: 0 }, end: { line: 1, col: 2, bytePos: 1 } },
      message: "`x` is never used", code: "no-unused-vars", hint: "prefix with underscore",
    };
    writeFileSync(join(root, "deno-lint-report.json"), JSON.stringify(denoReport([diagnostic])));
    expect(run("init", "--profile", "deno-lint@1", "--rules", "no-unused-vars").status).toBe(0);
    expect(run("check").status).toBe(0);
    const baseline = JSON.parse(readFileSync(join(root, ".ratchet-strap.json"), "utf8"));
    expect(baseline.adapter).toBe("deno-lint-identities@1");
  });

  test("Biome --exec-biome runs the installed local package", () => {
    const directory = join(root, "node_modules/@biomejs/biome");
    mkdirSync(join(directory, "bin"), { recursive: true });
    writeFileSync(join(directory, "package.json"), JSON.stringify({ name: "@biomejs/biome", version: "2.0.0" }));
    writeFileSync(
      join(directory, "bin/biome"),
      `console.log(${JSON.stringify(JSON.stringify(biomeReport([biomeWarning()])))}); process.exitCode = 1;`,
    );
    const init = run("init", "--profile", "biome@1", "--rules", "lint/suspicious/noDebugger", "--exec-biome");
    expect(init.status).toBe(0);
    const baseline = JSON.parse(readFileSync(join(root, ".ratchet-strap.json"), "utf8"));
    expect(baseline.identities["lint/suspicious/noDebugger"]).toHaveLength(1);
  });

  test("an --exec flag that does not match the profile is rejected", () => {
    const result = run("init", "--profile", "biome@1", "--rules", "lint/suspicious/noDebugger", "--exec-eslint");
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stderr).error).toContain("Profile biome@1 uses biome; use --exec-biome");
  });
});
