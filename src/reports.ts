import type { AdapterId } from "./types.js";
import type { IdentityAdapterId } from "./identity-types.js";
import { parseBiomeReports } from "./biome-report.js";
import { parseDenoLintReports } from "./deno-lint-report.js";
import { parseEslintReports } from "./eslint-report.js";
import { parseOxlintReports } from "./oxlint-report.js";
import type { ParsedReport } from "./report-types.js";

export function parseReports(
  reports: unknown,
  options: { adapter: AdapterId | IdentityAdapterId; root?: string },
): ParsedReport {
  switch (options.adapter) {
    case "eslint-json@1":
    case "eslint-identities@1": {
      const files = parseEslintReports(reports, { root: options.root, requireSuppressed: true });
      return { files, scannedFiles: files.length };
    }
    case "biome-identities@1":
      return parseBiomeReports(reports, { root: options.root });
    case "oxlint-identities@1":
      return parseOxlintReports(reports, { root: options.root });
    case "deno-lint-identities@1":
      return parseDenoLintReports(reports, { root: options.root });
  }
}
