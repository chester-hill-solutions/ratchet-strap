import type { AdapterId } from "./types.js";
import type { IdentityAdapterId } from "./identity-types.js";
import { getHouseRules } from "./house-rules.js";

export type LinterId = "eslint" | "biome" | "oxlint" | "deno-lint";
export type ProfileId = "eslint@1" | "eslint-counts@1" | "biome@1" | "oxlint@1" | "deno-lint@1";

export interface Profile {
  id: ProfileId;
  adapter: AdapterId | IdentityAdapterId;
  mode: "counts" | "identities";
  description: string;
  tool?: LinterId;
  report?: string;
  rules?: readonly string[];
  config?: string;
  eslintConfig?: string;
  cacheLocation?: string;
  eslintDirectory?: string;
}

export const profiles: readonly Profile[] = [
  {
    id: "eslint@1",
    adapter: "eslint-identities@1",
    mode: "identities",
    description: "Reject new ESLint violations and stale baseline entries",
    tool: "eslint",
    report: "eslint-report.json",
  },
  {
    id: "eslint-counts@1",
    adapter: "eslint-json@1",
    mode: "counts",
    description: "Per-rule ESLint warning and suppressed-diagnostic budgets",
    tool: "eslint",
    report: "eslint-report.json",
  },
  {
    id: "biome@1",
    adapter: "biome-identities@1",
    mode: "identities",
    description: "Reject new Biome lint diagnostics and stale baseline entries",
    tool: "biome",
    report: "biome-report.json",
  },
  {
    id: "oxlint@1",
    adapter: "oxlint-identities@1",
    mode: "identities",
    description: "Reject new Oxlint diagnostics and stale baseline entries",
    tool: "oxlint",
    report: "oxlint-report.json",
  },
  {
    id: "deno-lint@1",
    adapter: "deno-lint-identities@1",
    mode: "identities",
    description: "Reject new Deno lint diagnostics and stale baseline entries",
    tool: "deno-lint",
    report: "deno-lint-report.json",
  },
];

export function getProfile(id: string): Profile {
  const profile = profiles.find((entry) => entry.id === id);
  if (!profile) throw new Error(`Unknown profile: ${id}. Supported: ${profiles.map((entry) => entry.id).join(", ")}`);
  return profile;
}

export function profileForAdapter(adapter: AdapterId | IdentityAdapterId): Profile {
  const profile = profiles.find((entry) => entry.adapter === adapter);
  if (!profile) throw new Error(`Unknown adapter: ${adapter}`);
  return profile;
}

export function linterForProfile(profile: Profile): LinterId {
  return profile.tool ?? "eslint";
}

export function describeRules() {
  const policy = getHouseRules().policy;
  return { policy: policy?.id ?? null, rules: policy?.rules ?? {}, profiles };
}
