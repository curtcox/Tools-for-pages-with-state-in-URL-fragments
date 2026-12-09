# Client rollout — v0.8.1 (2026-12-08, America/Chicago)

Kit v0.8.0 (self-hosted 256t content, HashBin SDK v0.7.0) and v0.8.1 (a relative
`selfHosted` URL with no page base falls back to 256t.us) are published GitHub Releases;
both release workflows passed in Chromium, Firefox and WebKit. HashBin SDK v0.7.0 is
live at `https://hashbin.org/sdk/v0.7.0/` and matches its SRI. No client was moved to v0.8.0.

Each client below vendored `fragment-kit-v0.8.1` from the published archive
(`vendor-sync --check --published`), moved every reference from v0.7.0 and now publishes
with the kit's default HashBin SDK v0.7.0. Older pin directories were kept.

Only PythonOnline's gallery names 256t content that must be fetched (13 CIDs, 8.3 MB,
including PyBot's nine chunks). The others use inline CIDs (64 bytes or fewer, decoded
locally), bundled `sheets-asset:` pictures, or no 256t content, so they need no
`256t/` directory.

Local evidence: unit tests and `npm run check` for every client below. Gallery covers were
re-rendered against a local server for the eight clients pushed last; media bytes came out
unchanged except for fingerprints and preview manifest hashes. Local browser suites ran for
PythonOnline (Chromium ✅, WebKit ✅) and pages (Chromium ✅, WebKit ✅). Local Firefox
cannot launch on this Mac ("Could not find profile folder"), so Firefox evidence is CI only.
PythonOnline's local Chromium and WebKit runs include a 256t sample with `256t.us` and
`256t.org` both blocked.

| Client | `main` | State |
| --- | --- | --- |
| livelier | `84c689f` | pushed; [48211923619](https://github.com/curtcox/livelier/actions/runs/48211923619) ✅ (CI browsers + deploy); recovery origin serves v0.8.1 |
| R | `b338f7b` | pushed; tests ✅ on push, Pages deploy failed twice ("Fetching artifact metadata failed"), [48215251077](https://github.com/curtcox/R/actions/runs/48215251077) ✅ deployed; recovery origin serves v0.8.1 |
| notebooks | `0fcb28b` | pushed; [48212154794](https://github.com/curtcox/notebooks/actions/runs/48212154794) ✅; recovery origin serves v0.8.1 |
| gripeline | `251df17` | pushed; Publish to GitHub Pages ✅; `/editor/` serves v0.8.1 |
| PythonOnline | `9225594` | pushed; [48217867401](https://github.com/curtcox/PythonOnline/actions/runs/48217867401) ✅ (CI browsers + deploy); recovery origin serves v0.8.1 and `256t/index.json` (13 CIDs) |
| GnuplotOnline | `3f1b40f` | pushed; [48217879656](https://github.com/curtcox/GnuPlotOnline/actions/runs/48217879656) ✅; recovery origin serves v0.8.1 |
| ManimOnline | `7e5066a` | pushed; [48217889504](https://github.com/curtcox/ManimOnline/actions/runs/48217889504) ✅; recovery origin serves v0.8.1 |
| apptron | `5f1c8a5` | pushed; Test and [Deploy Pages 48217909367](https://github.com/curtcox/apptron/actions/runs/48217909367) ✅; recovery origin serves v0.8.1 |
| modl | `dab6a86` | pushed; [48217916815](https://github.com/curtcox/modl/actions/runs/48217916815) ✅; recovery origin serves v0.8.1 |
| pages | `db3b481` | first push failed CI in all browsers: the v0.6.0 SDK SRI was left in `src/fragment-config.mjs`, so pre-kit Publish returns could not load the SDK. Fixed; [48219947851](https://github.com/curtcox/pages/actions/runs/48219947851) ✅ (CI browsers + deploy); recovery origin serves v0.8.1. No other client kept the old SRI. |
| sheets | `12a3cc4` | pushed; [48217931266](https://github.com/curtcox/sheets/actions/runs/48217931266) ✅; recovery origin serves v0.8.1 |
| AudioOnline | `1735c06` | pushed; [Test 48218029235](https://github.com/curtcox/AudioOnline/actions/runs/48218029235) ✅ after one WebKit rerun (Play/Pause timing); owner-requested [Deploy 48222547001](https://github.com/curtcox/AudioOnline/actions/runs/48222547001) ✅; recovery origin serves v0.8.1 |

Canonical `*.hashbin.page` origins were not restaged.
