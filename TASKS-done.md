# Fragment Kit: work: archive

Finished tasks moved from [TASKS.md](TASKS.md) by `tasklines archive`. Their names are not reused there.

## Shared tools

- [x] Baseline: golden URL corpus for all ten apps ^baseline done:2026-11-04
- [x] Core: config, bytes, compression, envelope, CID, URL state, storage, scheduler ^core done:2026-11-04
- [x] HashBin store and panel, with a mock HashBin and the SDK vendored with SRI ^hashbin done:2026-11-04
- [x] QR encode, scan and accept, with vendored jsQR ^qr done:2026-11-04
- [x] Drafts and sharing ^drafts done:2026-11-04
- [x] Offline: service worker core, client, offline assets ^offline done:2026-11-04
- [x] Shell and mobile ^shell done:2026-11-04
- [x] Gallery, docs site and demo app ^gallery done:2026-11-04
- [x] Actions and tooling: reusable workflows, `vendor-sync`, `check`, contract suites, v0.1.0 ^tooling done:2026-11-04
- [x] Migrations: all ten apps on the kit ^migrations done:2026-11-05
- [x] Decide how client pin updates are opened: a fine-grained token stored here for a scheduled "kit update" workflow, or `vendor-sync` by hand ^kit-update-automation needs:decide who:curt done:2026-12-16
  From the master plan's "Risks and open items".
  Owner 2026-12-16 (asked in session): by hand: agents run vendor-sync in each client after a release. No stored token

## AI

- [x] Opt-in AI entry point, AI host, evaluation suites; released through v0.4.3 ^ai done:2026-11-08
- [x] All eleven client editors ship opt-in AI on canonical and recovery sites ^ai-fleet done:2026-11-12
- [x] Fix iPhone 14 failure of the real AI host popup contract test in full browser runs ^ai-host-iphone-flake who:claude done:2026-12-13
  testing/contract/ai-connections.spec.js:30 fails on [iPhone 14] in every full npm run test:browser (also at d60a0ea) but passes 20/20 run alone; likely load/timing.
  Cause: fixture page had no viewport meta, so iPhone emulation zoomed a 980px layout and WebKit hit-tested the host iframe button as the dialog (12/12 fail at 6 workers); with device-width viewport 12/12 pass, full browser suite 272 pass twice

## Library

- [x] Local library: named documents, history, export and import; released in 0.5.0 and rolled out to every client ^library done:2026-11-20

## Services

- [x] A0–A4: services contract, DBA frame, cronly and subetha endpoints, the kit's `src/connect/` ^services-a0-a4 done:2026-11-28
- [x] A5: demo connect panel against fakes, docs, release (0.7.0) ^services-a5 done:2026-12-07
- [x] C0–C1: decisions N1–N5, draft contract, asks filed in DBA, not-just-me and P2PMFA ^slice-c-plan done:2026-12-06
- [x] C2–C4 and C7: gated operations, notjustme.us client, P2PMFA handoffs and signed-link reader; released in 0.7.0 ^slice-c-kit done:2026-12-07
- [x] Named documents: save, load, merge and share a document by name through HashBin ^named-documents needs:js,docs,tests who:claude done:2026-12-19
  For Todo named lists (curtcox/todo ^named-lists): aliases.get/point expected/invite/join, mergeText, createNamedDocuments and its panel; released as 0.10.0. Needs hashbin.org ^shared-aliases and DBA ^hashbin-aliases-share live
  Released in v0.10.0; release run 50506045492 passed unit, Chromium, Firefox, WebKit and the demo check. First used by Todo.

## Ecosystem principles

- [x] Configure HashBin's service and content bases instead of always allowing `hashbin.org` and `256t.us` ^service-bases who:claude done:2026-12-13
  §3.3.4, §6.4. Several apps' own deviations wait on this.
  hashbin: {serviceBase, contentBase} config drives allowedHosts, HashBinStore (names, links, loads, SDK) and library/report loads; npm test 417 pass, check pass, browsers 271 pass + 1 flaky AI-host test (20/20 alone)
- [x] Audit this repository in full against PRINCIPLES.md ^audit-self who:claude done:2026-12-13
  Its deviations so far were found while auditing the fleet (2026-12-09).
  Audited main 2026-12-13: six deviations declared in AGENTS.md with tasks ^service-origins, ^ai-content-base, ^publish-disclosure, ^release-source, ^r1-callbacks, ^app-manifests; §4 and service-operation rules N/A
- [x] Build feedback report links on the configured content base instead of 256t.us ^report-content-base who:claude done:2026-12-13
  report256tUrl and formatReportMarkdown take no config; thread config.hashbin.contentBase through the feedback module (§6.4).
  Panel and Report Viewer pass config.hashbin.contentBase; report256tUrl, formatReportMarkdown and export helpers take {contentBase}; npm test 418 pass, check pass, browsers 271 pass + 1 pre-existing failure (^ai-host-iphone-flake)
- [x] Make the shared services' origins configurable, matched by the DBA frame's allowlist ^service-origins who:claude done:2026-12-13
  §3.3.4, §3.2.3. Origins are constants in src/connect/ (config.js, cronly.js, notjustme.js, p2pmfa.js, transport.js) and src/offline/sw-push.js; the frame enforces the same list, so DBA must accept configured origins too.
  Owner chose instance config: services.dba.frame takes another DBA instance's frame, each service an exact origin (audience = host), p2pmfa.origin, push ackOrigin; npm test 420 pass, check pass, browsers 272 pass (chromium, firefox, webkit, Pixel 7, iPhone 14)
- [x] Load AI model manifests and evaluation reports from the configured content base ^ai-content-base who:claude done:2026-12-13
  §6.4. loadManifest (via src/ai/client.js) and loadSuite/loadReport (src/ai/ui/compare.js) get no allowedHosts or contentBase from the app config.
  ai.loadModel and createCompareModels report loads use contentOptions(config); npm test 421 pass, check pass, browsers 272 pass (chromium, firefox, webkit, Pixel 7, iPhone 14)
- [x] Say before a HashBin save that anyone with the CID or link can read it ^publish-disclosure who:claude done:2026-12-13
  §10.1. src/hashbin/panel.js and the feedback panel's Save to HashBin; reports can include logs, environment, screenshots and the document.
  HashBin, feedback and library panels say anyone with the link/CID can read a save before approval and name configured hosts; npm test 421 pass, check pass, browsers 272 pass (chromium, firefox, webkit, Pixel 7, iPhone 14)
- [x] Let vendor-sync and kit-check take the release repository instead of fixing this one ^release-source who:claude done:2026-12-13
  §3.2.1, §3.2.3. Fixed URLs in tools/vendor-sync.mjs (lines 38, 90) and .github/workflows/kit-check.yml.
  vendor-sync --repo owner/name and kit-check release-repository input (default this repo; release.yml passes github.repository); live --published check of the v0.8.1 tag passes; npm test 422 pass, check pass, browsers 272 pass
- [x] Implement #r1. return-URL callbacks from spec/r1-callbacks.md ^r1-callbacks who:claude done:2026-12-13
  §7.8. Keep #hashbin_publish= as a legacy reader (§7.8.3); API in docs/contracts.md.
  src/core/callbacks.js (createCallbacks, takeCallbackRequest, callbackResponse) passes spec/vectors/r1.json; parse kind 'callback'; demo refuses unrequested answers; npm test 426 pass, check pass, browsers 277 pass (chromium, firefox, webkit, Pixel 7, iPhone 14)
- [x] Implement 256t-app.json capability manifests and the data-only registry from spec/256t-app.md ^app-manifests who:claude done:2026-12-13
  §7.9. The registry is replaceable by configuration (§7.9.2); manifests never cause code to load (§7.9.3).
  src/core/apps.js passes spec/vectors/256t-app.json; config apps.registry (empty kit default), createAppRegistry, fetchAppManifest, loadAppRegistry; chooser left as ^registry-chooser; npm test 430 pass, check pass, browsers 277 pass (chromium, firefox, webkit, Pixel 7, iPhone 14)
- [x] Name the configured DBA and service hosts in the connect module's error messages ^service-host-messages who:claude done:2026-12-13
  After ^service-origins, about 40 fixed messages in src/connect/ (dba.js FRAME_ERRORS, transport.js, gated.js, ui/) still say devicebasedauth.org, cronly.org or notjustme.us; the dialog, consent and hand-offs already name the configured hosts.
  Frame, transport, gated, hashbin, notjustme errors and connect panels name services.hosts; npm test 430 pass, check pass, browsers 277 pass (chromium, firefox, webkit, Pixel 7, iPhone 14)
- [x] Offer an Open with… chooser from the app registry that names the app, what is sent and what is lost ^registry-chooser who:claude done:2026-12-13
  spec/256t-app.md T4 and CLIENT-REUSE.md §3; createAppRegistry().find gives the candidates.
  createOpenWithDialog/openWithChoices; demo lists itself on loopback; npm test 431 pass, check pass, browsers 282 pass (chromium, firefox, webkit, Pixel 7, iPhone 14)
- [x] Let a page pin DBA frame 1.6 and check its messages strictly, so the P2PMFA ID app can use the kit ^strict-frame who:claude done:2026-12-15
  Asked for by P2PMFA ^fragment-kit (Curt decided 2026-12-15 to adopt the kit there).
  Released in v0.9.0; release workflow passed unit, Chromium, Firefox and WebKit. First used by the P2PMFA ID app.

## Architecture and DRY

- [x] Bring the 97 files still over a density limit under it, densest first: library.js, cronly.js, subetha.js, transport.js ^density-rest needs:js,tests who:claude done:2026-12-21
  No file is over a density limit; the baseline is empty. Unit 477 passed; Chromium, Firefox, WebKit, Pixel 7 and iPhone 14: 342 passed, 3 skipped (8e7e8cb).
