import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import type { LinterId } from "./profiles.js";

export interface RunnerOptions {
  config?: string;
  cacheLocation?: string;
}

export type EslintOptions = RunnerOptions;

function resolveNodeExecutable(
  root: string,
  packageName: string,
  bin: string,
  config: string | undefined,
  installMessage: string,
): string {
  try {
    const configPath = config ? resolve(root, config) : undefined;
    const require = createRequire(configPath ?? join(root, "package.json"));
    const executable = join(dirname(require.resolve(`${packageName}/package.json`)), bin);
    if (!statSync(executable).isFile()) throw new Error("Missing linter executable");
    return executable;
  } catch {
    throw new Error(installMessage);
  }
}

function runJsonProcess(command: string, args: string[], root: string, label: string, missingMessage?: string): unknown {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) {
    if (missingMessage && (result.error as NodeJS.ErrnoException).code === "ENOENT") throw new Error(missingMessage);
    throw new Error(`${label} failed (${result.status ?? result.signal}): ${result.error.message}`);
  }
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(`${label} failed (${result.status ?? result.signal}): ${result.stderr.slice(0, 2000)}`);
  }
  if (!result.stdout.trim()) throw new Error(`${label} returned no JSON output`);
  return JSON.parse(result.stdout);
}

/** Runs the consumer's installed ESLint; exit 1 is a report, not a tool failure. */
export function runEslint(root: string, options: EslintOptions = {}): unknown {
  const packageRoot = resolve(root);
  const eslint = resolveNodeExecutable(
    packageRoot, "eslint", "bin/eslint.js", options.config,
    "Install ESLint in the consuming repository before using --exec-eslint",
  );
  const args = [eslint, ".", "--format", "json"];
  if (options.config) args.push("--config", options.config);
  if (options.cacheLocation) args.push("--cache", "--cache-location", options.cacheLocation);
  else args.push("--no-cache");
  const result = spawnSync(process.execPath, args, {
    cwd: packageRoot,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error || (result.status !== 0 && result.status !== 1)) {
    throw new Error(`ESLint failed (${result.status ?? result.signal}): ${result.error?.message ?? result.stderr.slice(0, 2000)}`);
  }
  if (!result.stdout.trim()) throw new Error("ESLint returned no JSON output");
  return JSON.parse(result.stdout);
}

/** Runs the consumer's installed Biome linter; exit 1 is a report, not a tool failure. */
export function runBiome(root: string, options: RunnerOptions = {}): unknown {
  const packageRoot = resolve(root);
  const biome = resolveNodeExecutable(
    packageRoot, "@biomejs/biome", "bin/biome", options.config,
    "Install Biome in the consuming repository before using --exec-biome",
  );
  const args = [biome, "lint", "--reporter=json"];
  if (options.config) args.push("--config-path", options.config);
  args.push(".");
  return runJsonProcess(process.execPath, args, packageRoot, "Biome");
}

/** Runs the consumer's installed Oxlint; exit 1 is a report, not a tool failure. */
export function runOxlint(root: string, options: RunnerOptions = {}): unknown {
  const packageRoot = resolve(root);
  const oxlint = resolveNodeExecutable(
    packageRoot, "oxlint", "bin/oxlint", options.config,
    "Install Oxlint in the consuming repository before using --exec-oxlint",
  );
  const args = [oxlint, "--format", "json"];
  if (options.config) args.push("--config", options.config);
  args.push(".");
  return runJsonProcess(process.execPath, args, packageRoot, "Oxlint");
}

/** Runs Deno from node_modules/.bin when present, otherwise from PATH. */
export function runDenoLint(root: string, options: RunnerOptions = {}): unknown {
  const packageRoot = resolve(root);
  const local = join(packageRoot, "node_modules", ".bin", process.platform === "win32" ? "deno.cmd" : "deno");
  const deno = existsSync(local) ? local : "deno";
  const args = ["lint", "--json"];
  if (options.config) args.push("--config", options.config);
  args.push(".");
  return runJsonProcess(
    deno, args, packageRoot, "Deno lint",
    "Install Deno on PATH or in node_modules/.bin before using --exec-deno-lint",
  );
}

export function runLinter(tool: LinterId, root: string, options: RunnerOptions = {}): unknown {
  switch (tool) {
    case "eslint": return runEslint(root, options);
    case "biome": return runBiome(root, options);
    case "oxlint": return runOxlint(root, options);
    case "deno-lint": return runDenoLint(root, options);
  }
}
