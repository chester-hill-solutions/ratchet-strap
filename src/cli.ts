#!/usr/bin/env node
import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { runCli } from "./cli-command.js";
import { assertHouseRules, configureHouseRules } from "./house-rules.js";

/** Remove the flag from args and return its value, if present. */
function takeHouseRules(args: string[]): string | undefined {
  const index = args.findIndex((arg) => arg === "--house-rules" || arg.startsWith("--house-rules="));
  if (index === -1) return undefined;
  const arg = args[index] ?? "";
  if (arg.startsWith("--house-rules=")) {
    args.splice(index, 1);
    const value = arg.slice("--house-rules=".length);
    if (!value) throw new Error("--house-rules requires a path");
    return value;
  }
  const value = args[index + 1];
  if (value === undefined || value.startsWith("-")) {
    throw new Error("--house-rules requires a path");
  }
  args.splice(index, 2);
  return value;
}

async function loadHouseRules(args: string[]): Promise<void> {
  const explicit = takeHouseRules(args);
  if (explicit === undefined) {
    const target = resolve("house-rules/index.mjs");
    if (!existsSync(target)) return;
    await importHouseRules(target);
    return;
  }

  const given = resolve(explicit);
  if (!existsSync(given)) throw new Error(`House rules not found: ${explicit}`);
  const target = statSync(given).isDirectory() ? join(given, "index.mjs") : given;
  if (!existsSync(target)) throw new Error(`House rules not found: ${target}`);
  await importHouseRules(target);
}

async function importHouseRules(target: string): Promise<void> {
  const module: Record<string, unknown> = await import(pathToFileURL(target).href);
  const exported = module.default ?? module.houseRules;
  assertHouseRules(exported);
  configureHouseRules(exported);
}

const args = process.argv.slice(2);

try {
  await loadHouseRules(args);
  process.exitCode = runCli(args);
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
  process.exitCode = 2;
}
