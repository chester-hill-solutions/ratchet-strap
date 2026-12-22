import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeBaseline } from "./io.js";
import type { Baseline } from "./types.js";

const cliPath = fileURLToPath(new URL("./cli.ts", import.meta.url));
let root: string;
const baseline: Baseline = {
  schemaVersion: 1, adapter: "eslint-json@1", counts: { "no-console": 2, complexity: 0 },
};

function run(...args: string[]) {
  return spawnSync(process.execPath, [cliPath, ...args, "--root", root], { encoding: "utf8" });
}

function runRules(...args: string[]) {
  return spawnSync(process.execPath, [cliPath, "rules", ...args], { encoding: "utf8", cwd: root });
}

function writeHouseRules(file: string, content: string) {
  mkdirSync(join(root, file, ".."), { recursive: true });
  writeFileSync(join(root, file), content);
}

function setReport(messages: unknown[] = []) {
  writeFileSync(join(root, "eslint-report.json"), JSON.stringify([
    { filePath: join(root, "a.js"), messages, suppressedMessages: [] },
  ]));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "ratchet-strap-cli-"));
  writeFileSync(join(root, ".ratchet-strap.json"), JSON.stringify(baseline));
  writeFileSync(join(root, "a.js"), "export {};\n");
  setReport();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("RatchetStrap CLI", () => {
  test("check returns structured improvements without writing", () => {
    const original = readFileSync(join(root, ".ratchet-strap.json"), "utf8");
    const result = run("check");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).improvements).toHaveLength(1);
    expect(readFileSync(join(root, ".ratchet-strap.json"), "utf8")).toBe(original);
  });

  test("tighten previews, then writes only with --write", () => {
    const preview = run("tighten");
    expect(JSON.parse(preview.stdout).written).toBe(false);
    expect(JSON.parse(readFileSync(join(root, ".ratchet-strap.json"), "utf8")).counts["no-console"]).toBe(2);
    const saved = run("tighten", "--write");
    expect(saved.status).toBe(0);
    expect(JSON.parse(saved.stdout).written).toBe(true);
    expect(JSON.parse(readFileSync(join(root, ".ratchet-strap.json"), "utf8")).counts).toEqual({ "no-console": 0, complexity: 0 });
  });

  test("growth and hard errors return 1 and leave the file intact", () => {
    const original = readFileSync(join(root, ".ratchet-strap.json"), "utf8");
    for (const message of [
      { ruleId: "complexity", severity: 1, message: "Too complex" },
      { ruleId: null, severity: 2, message: "Parsing error" },
    ]) {
      setReport([message]);
      const result = run("tighten", "--write");
      expect(result.status).toBe(1);
      expect(JSON.parse(result.stdout).ok).toBe(false);
      expect(readFileSync(join(root, ".ratchet-strap.json"), "utf8")).toBe(original);
    }
  });

  test("inspect discovers rules and detector versions without running ESLint", () => {
    rmSync(join(root, "eslint-report.json"));
    const result = run("inspect");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).counts).toEqual(baseline.counts);
  });

  test("init records explicit tracked rules including zeros and refuses overwrite", () => {
    expect(run("init", "--rules", "no-console,complexity", "--baseline", "new.json").status).toBe(0);
    expect(JSON.parse(readFileSync(join(root, "new.json"), "utf8")).identities).toEqual({ "no-console": [], complexity: [] });
    expect(run("init", "--rules", "no-console", "--baseline", "new.json").status).toBe(2);
  });

  test("init refuses to grandfather hard errors", () => {
    setReport([{ ruleId: "broken", severity: 2, message: "Bad code" }]);
    expect(run("init", "--rules", "no-console", "--baseline", "new.json").status).toBe(1);
    expect(readdirSync(root)).not.toContain("new.json");
  });

  for (const args of [
    ["check", "--unknown"], ["check", "--baseline"], ["check", "--write"],
    ["check", "--report", "a.json", "--exec-eslint"], ["unknown"],
    ["init", "--rules", "a,a", "--baseline", "new.json"],
  ]) {
    test(`rejects invalid arguments: ${args.join(" ")}`, () => expect(run(...args).status).toBe(2));
  }

  test("the ESLint runner uses a local installation and rejects abnormal exits even with JSON stdout", () => {
    const directory = join(root, "node_modules/eslint");
    mkdirSync(join(directory, "bin"), { recursive: true });
    writeFileSync(join(directory, "package.json"), JSON.stringify({ name: "eslint", version: "9.0.0" }));
    const localReport = readFileSync(join(root, "eslint-report.json"), "utf8");
    const entry = join(directory, "bin/eslint.js");
    writeFileSync(entry, `console.log(${JSON.stringify(localReport)}); process.exit(2);`);
    expect(run("check", "--exec-eslint").status).toBe(2);
    writeFileSync(entry, `console.log(${JSON.stringify(localReport)}); process.exit(1);`);
    expect(run("check", "--exec-eslint").status).toBe(0);
  });

  test("init --exec-eslint records the baseline using a local ESLint executable", () => {
    const directory = join(root, "node_modules/eslint");
    mkdirSync(join(directory, "bin"), { recursive: true });
    writeFileSync(join(directory, "package.json"), JSON.stringify({ name: "eslint", version: "9.0.0" }));
    const localReport = readFileSync(join(root, "eslint-report.json"), "utf8");
    writeFileSync(join(directory, "bin/eslint.js"), `console.log(${JSON.stringify(localReport)});`);
    const result = run("init", "--rules", "no-console", "--baseline", "new.json", "--exec-eslint");
    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(join(root, "new.json"), "utf8")).identities).toEqual({ "no-console": [] });
  });

  test("--previous-baseline rejects baseline growth and accepts a valid predecessor", () => {
    writeFileSync(join(root, "previous.json"), JSON.stringify({
      schemaVersion: 1, adapter: "eslint-json@1", counts: { "no-console": 1, complexity: 0 },
    }));
    const growth = run("check", "--previous-baseline", "previous.json");
    expect(growth.status).toBe(1);
    expect(JSON.parse(growth.stdout).baselineGrowth).toEqual([
      { ruleId: "no-console", before: 1, now: 2, delta: 1 },
    ]);
    writeFileSync(join(root, "previous.json"), JSON.stringify({
      schemaVersion: 1, adapter: "eslint-json@1", counts: { "no-console": 2, complexity: 0 },
    }));
    const valid = run("check", "--previous-baseline", "previous.json");
    expect(valid.status).toBe(0);
    expect(JSON.parse(valid.stdout).baselineGrowth).toEqual([]);
  });

  test("add previews without writing and saves the proposed baseline only with --write", () => {
    const path = join(root, ".ratchet-strap.json");
    const original = readFileSync(path, "utf8");
    const preview = run("add", "--rules", "no-alert");
    expect(preview.status).toBe(0);
    expect(JSON.parse(preview.stdout).written).toBe(false);
    expect(JSON.parse(preview.stdout).proposedBaseline.counts["no-alert"]).toBe(0);
    expect(readFileSync(path, "utf8")).toBe(original);
    const saved = run("add", "--rules", "no-alert", "--write");
    expect(saved.status).toBe(0);
    expect(JSON.parse(saved.stdout).written).toBe(true);
    expect(JSON.parse(readFileSync(path, "utf8")).counts["no-alert"]).toBe(0);
  });

  test("unknown commands such as migrate are rejected", () => {
    const result = run("migrate");
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stderr).error).toBe("Unknown command: migrate");
  });
});

describe("house-rules CLI loading", () => {
  test("loads the default house-rules/index.mjs when present", () => {
    writeHouseRules("house-rules/index.mjs", 'export default { policy: { id: "default-policy", rules: {} } };');
    const result = runRules();
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).policy).toBe("default-policy");
  });

  test("loads a house-rules directory by resolving its index.mjs", () => {
    writeHouseRules("custom-rules/index.mjs", 'export default { policy: { id: "dir-policy", rules: {} } };');
    const result = runRules("--house-rules", "./custom-rules");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).policy).toBe("dir-policy");
  });

  test("loads a house-rules file with separate and equals flag forms", () => {
    writeHouseRules("rules/named.mjs", 'export const houseRules = { policy: { id: "named-policy", rules: {} } };');
    for (const args of [["--house-rules", "./rules/named.mjs"], ["--house-rules=./rules/named.mjs"]]) {
      const result = runRules(...args);
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout).policy).toBe("named-policy");
    }
  });

  test("a missing --house-rules value exits 2 without consuming another option", () => {
    for (const args of [["--house-rules"], ["--house-rules", "--baseline", "x.json"], ["--house-rules="]]) {
      const result = runRules(...args);
      expect(result.status).toBe(2);
      expect(JSON.parse(result.stderr).error).toBe("--house-rules requires a path");
    }
  });

  test("an explicit missing house-rules path exits 2 with a clear message", () => {
    const missingFile = runRules("--house-rules", "./missing.mjs");
    expect(missingFile.status).toBe(2);
    expect(JSON.parse(missingFile.stderr).error).toBe("House rules not found: ./missing.mjs");
    mkdirSync(join(root, "empty-rules"));
    const missingIndex = runRules("--house-rules", "./empty-rules");
    expect(missingIndex.status).toBe(2);
    expect(JSON.parse(missingIndex.stderr).error).toContain("House rules not found:");
  });

  test("a module without a default or houseRules export exits 2 with a clear message", () => {
    writeHouseRules("bad-rules.mjs", "export const goldenProfiles = {};");
    const result = runRules("--house-rules", "./bad-rules.mjs");
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stderr).error).toBe("House rules module must export an object as default or houseRules");
  });
});

describe("baseline writes", () => {
  test("a changed baseline or another writer prevents replacement", () => {
    const path = join(root, ".ratchet-strap.json");
    expect(() => writeBaseline(path, baseline, "stale")).toThrow("changed during");
    const original = readFileSync(path, "utf8");
    writeFileSync(`${path}.lock`, "another process");
    expect(() => writeBaseline(path, baseline, original)).toThrow();
    expect(readFileSync(path, "utf8")).toBe(original);
    expect(readFileSync(`${path}.lock`, "utf8")).toBe("another process");
    expect(readdirSync(root).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  test("an unrecognized lock is preserved and the error names the lock path", () => {
    const path = join(root, ".ratchet-strap.json");
    const original = readFileSync(path, "utf8");
    writeFileSync(`${path}.lock`, "not json");
    expect(() => writeBaseline(path, baseline, original)).toThrow(`${path}.lock`);
    expect(readFileSync(`${path}.lock`, "utf8")).toBe("not json");
    expect(readFileSync(path, "utf8")).toBe(original);
  });

  test("a lock left by a dead process is removed and the baseline is written", () => {
    const path = join(root, ".ratchet-strap.json");
    const original = readFileSync(path, "utf8");
    const dead = spawnSync(process.execPath, ["-e", ""], { encoding: "utf8" });
    const deadPid = dead.pid;
    if (deadPid === undefined) throw new Error("Failed to spawn a short-lived process");
    writeFileSync(`${path}.lock`, JSON.stringify({ pid: deadPid, createdAt: new Date().toISOString() }));
    writeBaseline(path, baseline, original);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(baseline);
    expect(readdirSync(root).filter((name) => name.endsWith(".lock") || name.endsWith(".tmp"))).toEqual([]);
  });

  test("a lock held by a live process fails without deleting the lock", () => {
    const path = join(root, ".ratchet-strap.json");
    const original = readFileSync(path, "utf8");
    const lock = `${path}.lock`;
    const contents = JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() });
    writeFileSync(lock, contents);
    let message = "";
    try {
      writeBaseline(path, baseline, original);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain(lock);
    expect(message).toContain(String(process.pid));
    expect(readFileSync(lock, "utf8")).toBe(contents);
    expect(readFileSync(path, "utf8")).toBe(original);
    expect(readdirSync(root).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });
});
