# 0002 — Multi-linter adapters

Status: accepted, 2026-12-22.

## Context

ESLint is no longer the only linter a JavaScript or TypeScript repository uses.
Biome, Oxlint and Deno lint are common replacements or complements, and each
already produces machine-readable JSON. RatchetStrap's value is the deterministic
baseline comparison, not any one linter's rule set.

The engine originally shipped only the ESLint adapter and runner. Adding another
linter must not silently reinterpret an existing ESLint baseline or mix rule
namespaces.

## Decision

Keep the baseline, identity and predecessor machinery linter-neutral and put the
tool-specific parsing behind pinned adapters:

| Linter | Identity adapter | Profile | Runner flag |
| --- | --- | --- | --- |
| ESLint | `eslint-identities@1` | `eslint@1` | `--exec-eslint` |
| Biome | `biome-identities@1` | `biome@1` | `--exec-biome` |
| Oxlint | `oxlint-identities@1` | `oxlint@1` | `--exec-oxlint` |
| Deno lint | `deno-lint-identities@1` | `deno-lint@1` | `--exec-deno-lint` |

- The adapter id is stored in the baseline and selects the report parser. A
  baseline cannot switch linters without a separately reviewed migration.
- Rule ids stay in the linter's native vocabulary: ESLint `ruleId`, Biome
  `category` (for example `lint/suspicious/noDebugger`), Oxlint `code` (for
  example `eslint(no-debugger)`) and Deno lint `code` (for example
  `no-unused-vars`).
- Identity mode is supported for every linter. `eslint-counts@1` remains the
  ESLint-only compatibility count profile.
- Runners read the selected linter from the consuming repository. Biome and
  Oxlint resolve their npm packages locally; Deno uses `node_modules/.bin/deno`
  when present, otherwise `deno` on PATH.
- `--config FILE` passes a config path to the selected runner;
  `--eslint-config FILE` remains an ESLint alias.

## Consequences

- Existing ESLint baselines and default output are unchanged.
- Each linter gets its own default report file (`eslint-report.json`,
  `biome-report.json`, `oxlint-report.json`, `deno-lint-report.json`).
- Biome, Oxlint and Deno lint JSON reports do not include inline-suppressed
  diagnostics. Only the ESLint adapter can count suppressions; the others
  ratchet the diagnostics those tools emit.
- Tool output is treated as an external contract. Each parser validates shape and
  severities and rejects malformed input rather than guessing.
- New linters require an adapter id, parser, runner, profile and tests with both a
  fault and a control fixture.
