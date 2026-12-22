import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runBiome, runDenoLint, runLinter, runOxlint } from "./runner.js";

let root: string;

function nodePackage(name: string, bin: string, body: string): void {
  const directory = join(root, "node_modules", name);
  mkdirSync(join(directory, "bin"), { recursive: true });
  writeFileSync(join(directory, "package.json"), JSON.stringify({ name, version: "1.0.0" }));
  writeFileSync(join(directory, "bin", bin), body);
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ratchet-linter-runner-")));
  writeFileSync(join(root, "package.json"), "{}\n");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("installed linter process boundaries", () => {
  test("runs Biome lint with the JSON reporter and config path", () => {
    nodePackage("@biomejs/biome", "biome", 'console.log(JSON.stringify(process.argv.slice(2))); process.exitCode = 1;');
    expect(runBiome(root, { config: "biome.json" })).toEqual([
      "lint", "--reporter=json", "--config-path", "biome.json", ".",
    ]);
    expect(runLinter("biome", root)).toEqual(["lint", "--reporter=json", "."]);
  });

  test("runs Oxlint with its JSON format and config flag", () => {
    nodePackage("oxlint", "oxlint", 'console.log(JSON.stringify(process.argv.slice(2))); process.exitCode = 1;');
    expect(runOxlint(root, { config: "oxlint.json" })).toEqual([
      "--format", "json", "--config", "oxlint.json", ".",
    ]);
    expect(runLinter("oxlint", root)).toEqual(["--format", "json", "."]);
  });

  test("runs a local Deno binary with lint --json and config", () => {
    const directory = join(root, "node_modules", ".bin");
    mkdirSync(directory, { recursive: true });
    const deno = join(directory, "deno");
    writeFileSync(deno, '#!/usr/bin/env node\nconsole.log(JSON.stringify(process.argv.slice(2))); process.exitCode = 1;\n');
    chmodSync(deno, 0o755);
    expect(runDenoLint(root, { config: "deno.json" })).toEqual([
      "lint", "--json", "--config", "deno.json", ".",
    ]);
    expect(runLinter("deno-lint", root)).toEqual(["lint", "--json", "."]);
  });

  for (const [description, run, message] of [
    ["Biome", (root: string) => runBiome(root), /Install Biome/],
    ["Oxlint", (root: string) => runOxlint(root), /Install Oxlint/],
  ] as const) {
    test(`missing ${description} has a clear install message`, () => {
      expect(() => run(root)).toThrow(message);
    });
  }

  test("abnormal exits and empty output are tool failures", () => {
    nodePackage("oxlint", "oxlint", 'console.error("broken tool"); process.exitCode = 2;');
    expect(() => runOxlint(root)).toThrow(/Oxlint failed \(2\).*broken tool/);
    nodePackage("oxlint", "oxlint", 'process.exitCode = 0;');
    expect(() => runOxlint(root)).toThrow(/no JSON output/);
  });
});
