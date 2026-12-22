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

## Tool survey (2026-12-21)

Each candidate was run on `src/` at v0.11.0, outside the repository. All finish in under two seconds.

| Tool | Version, license | What it reported |
| --- | --- | --- |
| dependency-cruiser | 18.9.1, MIT, 18 direct dependencies | 14 backward imports, among them every one in finding 6 except the sibling import of `text`; no cycles |
| jscpd | 5.4.4, MIT, native binary, no JavaScript dependencies | 40 clones, 1.3% of tokens, at 40 tokens and 3 lines |
| ESLint | 10.17.0, MIT, 30 direct dependencies | 285 lines over 200 characters, 576 lines with more than two statements, 5 files over 400 lines, 34 functions over complexity 25, 24 unused names |

Not run: madge (dependency-cruiser covers it and also takes rules), knip (`exports` publishes `./*`, so
every file is an entry point and it has little to say), semgrep and ast-grep (ESLint selectors and a
small script cover the same rules without another binary), and Prettier or Biome (reformatting all
of `src/` in one step would bury the real changes; the density limits get there file by file).

Pick for each finding:

1. **Validation helpers**: jscpd found the copied `plain`/`bad` blocks in `connect/`, but not one-line
   copies elsewhere or same-purpose helpers with different names. Pick: jscpd, plus a custom check that
   a module-level helper name is not defined in two files.
2. **Identifier patterns**: none of the three. Pick: a custom check for a regex literal in two files.
3. **Format and message names**: none. Pick: a custom check for a `fragment-kit-…` literal outside the
   formats module, and a comparison for the classic worker script, which cannot import.
4. **Near-duplicate procedures**: jscpd reported `base()` and `origin()` (77 tokens). Pick: jscpd.
5. **Limits**: ESLint's `no-magic-numbers` flags too much to be useful. Pick: a custom check for byte
   and count literals that already have a name.
6. **Layering**: dependency-cruiser. The rule is a table of allowed areas and a cycle search, so a custom
   check on the parsed imports does the same without 18 dependencies. Pick: custom.
7. **Checks as procedure**: no tool. The SDK pins are now a table. The storage rule wants an AST: pick an
   ESLint selector, which also sees `window.localStorage` and `localStorage['x']`.
8. **Density**: ESLint `max-len`, `max-statements-per-line` and `max-lines`, with a ratchet kept as
   counts per file.

Recommended: adopt **ESLint** and **jscpd** at exact versions, with **espree** (ESLint's own parser)
declared for the custom checks. Keep them in `devDependencies` and the checks in `scripts/`, outside
the shipped kit: `tools/check.mjs` also runs in consumers, which have no dev dependencies. ESLint 10
needs Node 22.13, one minor above the kit's stated 22.12; this affects development only.
