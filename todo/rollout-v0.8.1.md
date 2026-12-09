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

Local evidence: unit tests and every non-rendering check. Local browser suites and gallery
cover rendering were **not run**: starting a local web server was refused in this session.

| Client | `main` | State |
| --- | --- | --- |
| livelier | `84c689f` | pushed; [48211923619](https://github.com/curtcox/livelier/actions/runs/48211923619) ✅ (CI browsers + deploy); recovery origin serves v0.8.1 |
| R | `b338f7b` | pushed; tests ✅ on push, Pages deploy failed twice ("Fetching artifact metadata failed"), [48215251077](https://github.com/curtcox/R/actions/runs/48215251077) ✅ deployed; recovery origin serves v0.8.1 |
| notebooks | `0fcb28b` | pushed; [48212154794](https://github.com/curtcox/notebooks/actions/runs/48212154794) ✅; recovery origin serves v0.8.1 |
| gripeline | `251df17` | pushed; Publish to GitHub Pages ✅; `/editor/` serves v0.8.1 |
| PythonOnline | local `1807177`, **not pushed** | self-hosts its gallery's 256t content in `256t/`; covers must be re-rendered (`npm run gallery`) before `npm run check` passes |
| GnuplotOnline, ManimOnline, AudioOnline, apptron, modl, pages, sheets | local commits, **not pushed** | kit pin only; gallery covers (or AudioOnline's gallery assets) must be re-rendered before `npm run check` passes |

Canonical `*.hashbin.page` origins were not restaged.
