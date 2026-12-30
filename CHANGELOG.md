# Changelog

## 0.8.2 — 2026-12-30

- Keep numbered paths, rule IDs and occurrence suffixes fixed when comparing lint metrics.
  Moving a finding from `v2/` to `v1/` now counts as a new finding.

## 0.8.1 — 2026-12-22

- Corrected the README npm alias examples to `^0.8.0`, added the website link, and
  generalized CONTRIBUTING, SECURITY and house-rules docs from ESLint-only to all
  supported linters.
- Updated package metadata for npm discovery (Biome, Oxlint and Deno keywords;
  package homepage points at the website) and fixed the website's README profile
  anchor.

## 0.8.0 — 2026-12-22

- Added identity-mode support for Biome (`biome-identities@1` / `biome@1`), Oxlint (`oxlint-identities@1` / `oxlint@1`) and Deno lint (`deno-lint-identities@1` / `deno-lint@1`) for both saved JSON reports and the new `--exec-biome`, `--exec-oxlint` and `--exec-deno-lint` runners.
- Added `--config FILE` for the selected runner; `--eslint-config` remains the ESLint alias. Profile-specific default report names are `biome-report.json`, `oxlint-report.json` and `deno-lint-report.json`.
- Baseline adapters pin the linter and report format, so a baseline cannot silently switch between ESLint, Biome, Oxlint and Deno lint. The public profile list now reports these profiles, and `--adapter` accepts the new identity adapters.
- Biome, Oxlint and Deno lint are identity-only. Their JSON reports do not expose inline-suppressed diagnostics, so only ESLint can count suppressed findings; hard errors from the other tools still fail the gate.
- Added parser, adapter, runner and CLI tests for all three linters, including malformed-report rejection and profile/runner mismatch checks.
- Updated the README, website copy, `llms.txt` and a new ADR (`docs/adr/0002-multi-linter-adapters.md`) to document the supported linters and their limitations.

## 0.7.4 — 2026-12-22

- `--house-rules` accepts a file or a directory (loading `<dir>/index.mjs`), supports
  both `--house-rules PATH` and `--house-rules=PATH`, rejects a missing value with
  exit code 2, validates that the module exports an object as `default` or
  `houseRules`, and is documented in CLI help.
- `configureHouseRules` now rejects non-object values so programmatic misuse fails
  with a clear error instead of `Cannot read properties of undefined`.
- Stale baseline lock files record the writer PID and are recovered when that
  process is no longer alive. A live holder or an unrecognized lock is preserved
  and reported with the lock path.
- Documented the deliberate identity tradeoff: line and column are omitted, so an
  identical rule+message diagnostic replaced within the same file at the same
  occurrence ordinal is indistinguishable and does not fail the gate.
- Removed the nonexistent `migrate` command from the website copy.
- `prepublishOnly` now uses `bun run build`.
- Added CLI-entry tests for house-rules loading, `--previous-baseline`, `add`
  preview/write, `init --exec-eslint`, rejected commands, and lock recovery.

## 0.7.3 — 2026-11-30

- A baseline that **lowers** a metric (for example a complexity that went from
  133 to 131) is now a tightening, not growth. `baselineGrowth` pairs the new
  identity with the previous higher metric exactly as `added` pairs with
  `stale`. Raising a metric in the baseline still fails.

## 0.7.2 — 2026-11-18

- The build now removes `dist` before compiling, so deleted modules cannot ship
  as stale compiled files.
- Bare-name npm alias documented.
- README leads with the deterministic mechanism and the two house-rule examples.

## 0.7.1 — 2026-11-18

- Documented the npm alias for installing under the bare `ratchet-strap` name
  without publishing a personal wrapper package.
- The README now leads with the deterministic mechanism and the two house-rule
  examples.

## 0.7.0 — 2026-11-17

First public release.

- Extracted from the Chester Hill Solutions monorepo as a standalone package.
- The engine ships the mechanism only: identity and count baselines, adapters,
  the ESLint runner, the CLI and the twelve golden defaults.
- Thresholds, golden profiles and enabled sets moved to a vendorable
  `house-rules/` directory. The CLI loads `house-rules/index.mjs` by default.
- Packaging is self-contained: no private registry or workspace dependency.
- Ships only `eslint@1` and `eslint-counts@1`. The legacy compatibility adapters remain in the private source repository and are not part of the public package.

Earlier development history is retained in the private source repository.
