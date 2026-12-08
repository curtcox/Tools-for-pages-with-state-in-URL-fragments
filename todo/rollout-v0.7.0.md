# Client rollout — v0.7.0 (2026-12-07/08, America/Chicago)

Every client vendored `fragment-kit-v0.7.0` from the published archive (checksums
and published manifest verified; `vendor-sync --check --published` in each repo),
moved every runtime reference from its previous pin and pushed directly to `main`.
Older pin directories were kept. No client adopted the opt-in services entry point.
CI runs below include Chromium, Firefox and WebKit on Linux; locally Firefox did
not launch on macOS, so local evidence is Chromium/WebKit (and Pixel 7/iPhone 14
contracts) only. Canonical staging is recorded at the end of this file.

| Client | `main` | CI / deploy run | Recovery origin | HashBin SDK for Publish |
| --- | --- | --- | --- | --- |
| gripeline | `c6e7cf6` | [47949186003](https://github.com/curtcox/gripeline/actions/runs/47949186003) ✅ | serves v0.7.0 (`/editor/`) | v0.4.0 (own `loadSDK`) |
| livelier | `5f50549` | [47949634942](https://github.com/curtcox/livelier/actions/runs/47949634942) ✅ | `livelier-fragment-kit-v0.7.0` | v0.6.0 (kit default) |
| modl | `ceb1ac8` | [47950141696](https://github.com/curtcox/modl/actions/runs/47950141696) ✅ | `modl-fragment-kit-v0.7.0` | v0.4.0 (own `loadSDK`) |
| GnuplotOnline | `0fe23bb` | [47950640467](https://github.com/curtcox/GnuplotOnline/actions/runs/47950640467) ✅ | `gnuplot-fragment-kit-v0.7.0` | v0.6.0 |
| R | `1a5720d` | [47951159054](https://github.com/curtcox/R/actions/runs/47951159054) ✅ | `r-fragment-kit-v0.7.0` | v0.6.0 |
| sheets | `c0c986e` | [47953352243](https://github.com/curtcox/sheets/actions/runs/47953352243) ✅ | `sheets-fragment-kit-v0.7.0` | v0.6.0 |
| notebooks | `71d2846` | [47954509893](https://github.com/curtcox/notebooks/actions/runs/47954509893) ✅ | `notebook-fragment-kit-v0.7.0` | v0.6.0 |
| ManimOnline | `9c7abf0` | [47955394795](https://github.com/curtcox/ManimOnline/actions/runs/47955394795) ✅ | `manim-fragment-kit-v0.7.0` | v0.6.0 |
| PythonOnline | `3c24826` | [47949936049](https://github.com/curtcox/PythonOnline/actions/runs/47949936049) ✅ (attempt 2) | `python-fragment-kit-v0.7.0` | v0.6.0 |
| pages | `61024d6` | [47982160185](https://github.com/curtcox/pages/actions/runs/47982160185) ✅ | `pages-fragment-kit-v0.7.0` | v0.4.0 (own loader) |
| apptron | `a71d09e` | [test 47990242347](https://github.com/curtcox/apptron/actions/runs/47990242347), [deploy 47990242581](https://github.com/curtcox/apptron/actions/runs/47990242581) ✅ | `apptron-fragment-kit-v0.7.0` | v0.6.0 |
| AudioOnline | `6a3e0b5` | [test 47957863927](https://github.com/curtcox/AudioOnline/actions/runs/47957863927), owner-approved [deploy 48063321944](https://github.com/curtcox/AudioOnline/actions/runs/48063321944) ✅ (2026-12-08) | `audio-fragment-kit-v0.7.0` | v0.6.0 |

Notes:
- notebooks moved from v0.4.3 and now mounts the local document library (the kit's
  library contracts require it). The change also names library entries from the
  first heading and handles each fragment navigation once.
- apptron's `main` was already failing before the upgrade: Playwright 1.65.2's Chromium checks
  JSON module imports against `script-src`. `a71d09e` allows only `fragment-kit.config.json`.
- PythonOnline's first WebKit job failed on an intermittent share-link fetch error that also
  reproduces at its previous `main`; the failed job was rerun once.
- R's file-size baseline now accepts the v0.7.0 copies of the AI runtime WASM files.

## Canonical staging — v0.7.0 (2026-12-08, America/Chicago)

With the owner's approval, the eleven canonical apps were staged through
`deploy-owned-apps.yml` in `curtcox/hashbin.org`, one at a time, each cloning its
client's current `main`. All runs succeeded. Live checks then confirmed each origin's
`fragment-kit-v0.7.0` marker and HTTP 200 for `vendor/fragment-kit-v0.7.0/src/index.js`.
notebooks is not in the workflow's app list; `https://notebook.hashbin.page/` does
not respond (no HTTP status).

| App | Publisher run | Canonical origin |
| --- | --- | --- |
| gnuplot | [48063407574](https://github.com/curtcox/hashbin.org/actions/runs/48063407574) | https://gnuplot.hashbin.page/ |
| apptron | [48063563793](https://github.com/curtcox/hashbin.org/actions/runs/48063563793) | https://apptron.hashbin.page/ |
| python | [48063748036](https://github.com/curtcox/hashbin.org/actions/runs/48063748036) | https://python.hashbin.page/ |
| r | [48063886473](https://github.com/curtcox/hashbin.org/actions/runs/48063886473) | https://r.hashbin.page/ |
| livelier | [48064026922](https://github.com/curtcox/hashbin.org/actions/runs/48064026922) | https://livelier.hashbin.page/ |
| audio | [48064141713](https://github.com/curtcox/hashbin.org/actions/runs/48064141713) | https://audio.hashbin.page/ |
| manim | [48064275026](https://github.com/curtcox/hashbin.org/actions/runs/48064275026) | https://manim.hashbin.page/ |
| pages | [48064412535](https://github.com/curtcox/hashbin.org/actions/runs/48064412535) | https://pages.hashbin.page/ |
| sheets | [48064579195](https://github.com/curtcox/hashbin.org/actions/runs/48064579195) | https://sheets.hashbin.page/ |
| modl | [48064733109](https://github.com/curtcox/hashbin.org/actions/runs/48064733109) | https://modl.hashbin.page/ |
| gripeline | [48064872967](https://github.com/curtcox/hashbin.org/actions/runs/48064872967) | https://gripeline.hashbin.page/ |

## Follow-up cleanups (2026-12-08, America/Chicago)

All pushed to each client's `main`; CI and the GitHub Pages deploy passed for each, and the
recovery origins were checked live. The canonical `*.hashbin.page` origins were **not** restaged.

| Client | Commit | Change |
| --- | --- | --- |
| livelier, GnuplotOnline, R, PythonOnline | `334a400`, `e3fbb1d`, `18f3b24`, `ceaf349` | AGENTS.md: kit pin changes go directly on `main` |
| apptron | `9854389` | `docs/implementation.md` names kit v0.7.0 and the workflow tags in use (docs only; its Firefox CI job timed out installing browsers four times, so this commit is not deployed; the live site is unchanged) |
| ManimOnline | `e434ec0` | removed unused `vendor/fragment-kit-v0.5.0` (live path now 404) |
| R | `ad4f1be` | removed unused `vendor/fragment-kit-v0.5.0` (26 MB) and its size-baseline entries (live path now 404) |
| sheets | `f0a94a3` | removed unused `vendor/fragment-kit-v0.5.0` and regenerated the offline manifest (live path now 404) |
| gripeline | `7697447` | Publish loads HashBin SDK v0.6.0; the forced in-tab review wrapper is unchanged |
| modl | `dcced93`, `726ff38` | Publish loads HashBin SDK v0.6.0; local-API path and CSP entry moved to `/sdk/v0.6.0/` |
| pages | `8db5281`, `fe02171` | Publish loads HashBin SDK v0.6.0 with the v0.6.0 SRI hash |
| PythonOnline | `a977f95` | browser test waits for warm-worker downloads before share-link navigations (WebKit reported the cancelled fetches as page errors; 4/10 → 10/10) |

The SDK v0.4.0 → v0.6.0 diff leaves `HashBinClient` (constructor, `publish`,
`handlePublishCallback`) byte-identical; v0.6.0 adds `resolveAlias`, opt-in DOM sandbox
execution and a 204/205/304 sandbox fix. Many CI attempts today failed only in
`playwright install --with-deps` or apt installs on the runners and passed on rerun.
