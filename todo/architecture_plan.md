# Architecture: one definition per rule, enforced by the build

From a review of `main` at v0.11.0 (2026-12-20). The kit's security and release invariants are declared
once and checked by `tools/check.mjs`; its code structure is not. Small helpers and constants are
redefined per module, some imports run against the layering, and nothing in the build notices. That
makes a local patch the easy fix and lets copies drift. Tasks: TASKS.md, "Architecture and DRY" and
"Structural checks".

## Findings

Line numbers are as of v0.11.0.

1. **Validation helpers are redefined.** Unknown-field checks: `keys()` in `src/ai/data.js:7`,
   `only()` in `src/library/catalog.js:12`, `src/connect/cronly.js:25` and `src/connect/config.js:32`.
   A plain-object test (`getPrototypeOf`) is written in 13 files; `fail` in three.
2. **Identifier patterns are repeated.** `/^[A-Za-z0-9_-]{1,64}$/` is written in `connect/push.js`,
   `connect/dba.js`, `connect/subetha.js` (twice), `connect/cronly.js` and `offline/sw-push.js`
   under different names (`ID`, `TOPIC_NAME`, `MESSAGE_ID`, `ENDPOINT_ID`).
3. **Format and message names are literals in more than one place.** `'fragment-kit-report'`
   (`feedback/schema.js:4`, `core/envelope.js:31`), `'fragment-kit-library'` (`library/catalog.js:6`,
   `core/envelope.js:30`), `'fragment-kit-eval-report'` (`ai/eval/report.js`, `ai/ui/compare.js:73`),
   push message types (`connect/push.js:7`, `offline/sw-push.js:13`; the worker is a classic script and
   cannot import, so its copy needs a check, not an import).
4. **Near-duplicate procedures.** `base()` and `origin()` in `connect/config.js` differ by one clause.
5. **Limits are unnamed literals.** `1024 * 1024`, `65536`, `120000`, `10000` across `ai/`, `hashbin/`,
   `connect/`.
6. **Layering runs backwards.** `ui/shell.js` imports `feedback/`; `qr`, `hashbin` and `library` take
   `showFailure` from `feedback/on-error.js`; `connect/index.js:14` takes `createBudget` from `ai/`;
   `connect/subetha.js` takes `text` from its sibling `connect/cronly.js`.
7. **Checks are procedure where data would do.** `tools/check.mjs` has one `if` per upstream HashBin SDK
   SRI; the storage-prefix rule is a regex over source text.
8. **Density hides duplication.** Many lines over 200 characters with several statements
   (`ai/ui/compare.js`, `named/panel.js`, `connect/ui/jobs.js`); `feedback/panel.js` is 1,131 lines.

## Direction

- One shared validation module in `core` (plain object, exact keys, bounded JSON, identifiers, exact
  origins and base URLs, a single `fail`), and shapes declared as data rather than per-module code.
- One module for format names, message types and limits; anything that cannot import it is checked
  against it.
- A declared dependency graph between `src/` areas, checked by `npm run check`.
- Checks for duplicate code, repeated literals and density in `npm run check`, run by CI and the release
  workflow. Each check is proven by a fixture that must fail it.
- Dev-only tools are allowed (no production bundler, AGENTS.md). Pin exact versions, prefer few
  dependencies, and keep them out of `files` in package.json.

## Tools to evaluate

A starting list for `^structure-tools-survey`, not a decision: dependency-cruiser or madge (import
direction and cycles), jscpd (copy-paste), ESLint core rules (`max-len`, `max-statements-per-line`,
`max-lines`, `no-restricted-imports`, `complexity`), knip (unused exports and files), a formatter
(Prettier or Biome), semgrep or ast-grep custom rules (repeated regex and string literals), and small
custom checks in `tools/check.mjs` where a dependency is not worth it.
