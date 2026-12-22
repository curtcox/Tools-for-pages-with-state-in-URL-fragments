# Fragment Kit: work

The work list for this repository, in [Tasklines](https://github.com/curtcox/todo/blob/155fd140095286e1449c6c540c756ec7cb3953a2c71e76383761b6376a044c03/docs/formats/tasklines.md):
the only record of what is done and what is left. The plans in [todo/](todo/) hold the designs, decisions
and evidence: [master_plan.md](todo/master_plan.md), [ai_plan.md](todo/ai_plan.md),
[library_plan.md](todo/library_plan.md), [services_plan.md](todo/services_plan.md) and
[p2pmfa_notjustme_plan.md](todo/p2pmfa_notjustme_plan.md). [rollout-status.md](todo/rollout-status.md)
records releases and client rollouts. Agents: see "Work tracking" in [AGENTS.md](AGENTS.md).

Kit v0.9.0 is published (2026-12-15) and adds strict DBA frame checks for the P2PMFA ID app. No
client was moved to it: all twelve clients pin v0.8.1 (2026-12-08) on `main` and serve it on their
recovery origins. v0.10.0 (2026-12-19) adds named documents, and v0.11.0 (2026-12-19) bug reports from errors; both are for Todo so far.

- @curt Owner can:decide,review,release,secrets,ops,legal
- @claude Coding agent can:js,css,html,tests,docs
- @dba devicebasedauth.org, in ../device-based-auth
- @hashbin HashBin, in ../hashbin.org
- @p2pmfa P2PMFA, in ../P2PMFA
- @notjustme notjustme.us, in ../not-just-me

## Shared tools

From the master plan's "Phases". v0.1.0 was tagged at phase 8.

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
- [ ] Measure the coverage still unverified: native Safari, GPU and on-device R comparisons, other R providers ^ai-unverified needs:ops who:curt
  Listed in todo/ai_plan.md; nothing there is represented as passed.
- [x] Fix iPhone 14 failure of the real AI host popup contract test in full browser runs ^ai-host-iphone-flake who:claude done:2026-12-13
  testing/contract/ai-connections.spec.js:30 fails on [iPhone 14] in every full npm run test:browser (also at d60a0ea) but passes 20/20 run alone; likely load/timing.
  Cause: fixture page had no viewport meta, so iPhone emulation zoomed a 980px layout and WebKit hit-tested the host iframe button as the dialog (12/12 fail at 6 workers); with device-width viewport 12/12 pass, full browser suite 272 pass twice

## Library

- [x] Local library: named documents, history, export and import; released in 0.5.0 and rolled out to every client ^library done:2026-11-20

## Services

Slice A (todo/services_plan.md): cronly and subetha through devicebasedauth.org. Released in 0.7.0,
since 0.6.0 was tagged but never published.

- [x] A0–A4: services contract, DBA frame, cronly and subetha endpoints, the kit's `src/connect/` ^services-a0-a4 done:2026-11-28
- [x] A5: demo connect panel against fakes, docs, release (0.7.0) ^services-a5 done:2026-12-07
- [ ] A6: services deployed, with the owner's cronly deposit and paid run and DBA acceptance ^services-a6 needs:ops who:curt #external
  Not checked live when this list was made (2026-12-12). cronly one-time runs are live since 2026-12-06.
- [ ] A7: Pages Online pilot: pin, panels, push, browser tests with fakes, deploy, live acceptance on the canonical origin ^services-a7 after:services-a6
  No client has adopted the services entry point yet.

Slice B (todo/services_plan.md, rewritten 2026-12-21): HashBin through DBA, and direct routes that sign in with DBA.

- [ ] HashBin uploads through DBA (`connect/hashbin.js`) ^services-hashbin-dba
  - [ ] HashBin S24 owner steps ^hashbin-s24 who:hashbin #external
  Kit side is built (src/connect/hashbin.js, since 0.7.0); left: HashBin S24, then live acceptance.
- [ ] Direct routes: `connect/oauth.js`, cronly as an OAuth resource server, subetha public PKCE clients ^services-direct
  - [x] Revisit D2, since subetha's sign-in is now DBA OIDC, and refresh Slice B ^slice-b-d2 needs:decide who:curt done:2026-12-16
    Owner 2026-12-16 (asked in session): DBA is the direct sign-in route for both cronly and subetha, not Clerk. Work: ^slice-b-plan
  - [x] Rewrite the Slice B plan around DBA sign-in for cronly and subetha ^slice-b-plan needs:docs who:claude done:2026-12-21
    todo/services_plan.md, Slice B, from the sibling repositories' local main: DBA already signs in static apps, but both services take its token only on /mcp and it cannot be limited to an app's names, so service work comes first.
  - [ ] Decide whether to build the direct route now or hold it until the Pages Online pilot shows a need ^services-direct-go who:curt needs:decide
  - [ ] DBA: apps ask for resources as well as actions, and the token carries them ^direct-dba-resources who:dba after:services-direct-go #external
  - [ ] cronly and subetha: accept that token on the namespaced REST routes, with CORS ^direct-service-routes who:curt after:direct-dba-resources #external
  - [ ] Kit: connect/oauth.js, contract, fakes and browser tests ^direct-kit after:direct-dba-resources

Slice C (todo/p2pmfa_notjustme_plan.md): P2PMFA and notjustme.us. C2–C4 are in 0.7.0.

- [x] C0–C1: decisions N1–N5, draft contract, asks filed in DBA, not-just-me and P2PMFA ^slice-c-plan done:2026-12-06
- [x] C2–C4 and C7: gated operations, notjustme.us client, P2PMFA handoffs and signed-link reader; released in 0.7.0 ^slice-c-kit done:2026-12-07
- [ ] C5: the other repositories' asks ^slice-c-asks
  Tracked in each repository's own TASKS.md.
  - [ ] DBA: `B20`, FK1–FK5 (FK1 and FK5 built, not pushed; pushing DBA `main` deploys production) ^slice-c-dba who:dba #external
  - [ ] not-just-me: K1–K5, and `dba-fk5` there ^slice-c-notjustme who:notjustme #external
  - [ ] P2PMFA: FK1–FK2 (built, not deployed) ^slice-c-p2pmfa who:p2pmfa #external
- [ ] C6: reveal through the vault frame, with the AGENTS.md and contract amendment ^slice-c-reveal
  - [ ] notjustme.us V-5 (its K5, which waits on that repository's owner) ^notjustme-k5 who:notjustme #external
  Owner 2026-12-16 (asked in session): notjustme.us will not build the reveal frame (its K5), so no secret is revealed into another origin. Drop the reveal from this plan
- [ ] C8: Pages pilot with real circles and a real vault; small real spend recorded in rollout-status.md ^slice-c-pilot needs:ops who:curt after:slice-c-asks
- [ ] C9: signed-link writer, one minor after every consumer reads signed links ^slice-c-writer after:slice-c-pilot
- [x] Named documents: save, load, merge and share a document by name through HashBin ^named-documents needs:js,docs,tests who:claude done:2026-12-19
  For Todo named lists (curtcox/todo ^named-lists): aliases.get/point expected/invite/join, mergeText, createNamedDocuments and its panel; released as 0.10.0. Needs hashbin.org ^shared-aliases and DBA ^hashbin-aliases-share live
  Released in v0.10.0; release run 50506045492 passed unit, Chromium, Firefox, WebKit and the demo check. First used by Todo.

## Ecosystem principles

One task per declared deviation's plan (AGENTS.md, "Deviations from PRINCIPLES.md"). When a task is
done, remove its deviation from AGENTS.md in the same commit.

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

From a review on 2026-12-20 ([architecture_plan.md](todo/architecture_plan.md)): one definition per
helper, constant and rule, and imports that follow the layering. Fix the shared definition, never a copy.

- [x] Remove the structural duplication and backward imports found on 2026-12-20 ^dry needs:js,tests done:2026-12-21
  - [x] Move validation helpers into one core module: plain object, exact keys, bounded JSON, fail ^shared-validate needs:js,tests who:claude done:2026-12-21
    src/core/validate.js and connect/service.js; tests/validate.test.js; npm test 464 pass, check pass
  - [x] Name the shared identifier patterns once and replace the repeated {1,64} regexes ^shared-ids needs:js,tests after:shared-validate who:claude done:2026-12-21
    Patterns in src/core/validate.js, ALIAS_NAME in core/cid.js; only the classic sw-push.js worker keeps a copy
  - [x] Merge base() and origin() in connect/config.js into one exact-URL check in the shared module ^shared-url-check needs:js,tests after:shared-validate who:claude done:2026-12-21
    exactURL and isExactOrigin in src/core/validate.js
  - [x] Declare config and data shapes as data checked by the shared module, not per-module only() calls ^declarative-shapes needs:js,tests after:shared-validate who:claude done:2026-12-21
    checkShape over declared shapes in connect/config, connect/cronly, core/config and library/catalog; npm test 464 pass, check pass
  - [x] One module for format names and message types; envelope, compare and sw-push use or are checked against it ^shared-formats needs:js,tests who:claude done:2026-12-21
    src/core/formats.js; tests/formats.test.js compares the classic sw-push worker; npm test 467 pass
  - [x] Name byte, count and time limits once instead of literals across ai, hashbin and connect ^shared-limits needs:js,tests after:shared-formats who:claude done:2026-12-21
    src/core/limits.js and src/ai/limits.js; npm test 467 pass, check pass
  - [x] Fix backward imports: showFailure and the budget down to core, subetha off cronly, ui off feedback ^layering needs:js,tests who:claude done:2026-12-21
    budget in core, on-error in ui, shell opens feedback through runtime-context, subetha off cronly; npm test 464 pass, browsers 342 pass (chromium, firefox, webkit, Pixel 7, iPhone 14)
  - [x] Turn the per-version HashBin SDK SRI ifs in tools/check.mjs into a data table ^check-pins-data needs:js who:claude done:2026-12-21
    UPSTREAM_SDK_SRI table; an SDK file without an entry now fails; npm test 459 pass, check pass
  - [x] Split feedback/panel.js and the densest panels into smaller modules, one statement per line ^split-dense needs:js,tests after:structure-tools-survey who:claude done:2026-12-21
    Feedback, library, comparison, AI settings, jobs, messages, consent and named panels and the DBA frame are split; none is over a density limit. Unit 477 passed; Chromium, Firefox, WebKit, Pixel 7 and iPhone 14: 342 passed, 3 skipped.
  - [x] Add to AGENTS.md: fix the shared definition, never a local copy; create it first if none exists ^agents-dry-rule needs:docs,review who:claude done:2026-12-21
    Added with the wording Curt approved on 2026-12-21
  All ten parts done; npm run check keeps imports, copies and density from getting worse.
- [x] Bring the 97 files still over a density limit under it, densest first: library.js, cronly.js, subetha.js, transport.js ^density-rest needs:js,tests who:claude done:2026-12-21
  No file is over a density limit; the baseline is empty. Unit 477 passed; Chromium, Firefox, WebKit, Pixel 7 and iPhone 14: 342 passed, 3 skipped (8e7e8cb).

## Structural checks

Tools in the build and release that would have flagged what "Architecture and DRY" fixes
([architecture_plan.md](todo/architecture_plan.md), "Tools to evaluate").

- [ ] Make the build and release catch structural duplication, density and backward imports ^structure-checks needs:js,tests
  - [x] Survey tools that would have flagged each 2026-12-20 finding, with a pick per finding in the plan ^structure-tools-survey needs:docs who:claude done:2026-12-21
    Trial results and a pick per finding are in todo/architecture_plan.md
  - [ ] Choose which tools to adopt as pinned dev dependencies and which checks stay custom ^structure-tools-decide needs:decide who:curt after:structure-tools-survey
    Curt chose 2026-12-21: ESLint + jscpd as pinned dev dependencies, with espree; import graph, helper names, regexes and format names stay custom, in scripts/.
  - [x] Check a declared dependency graph between src/ areas, including no cycles, in npm run check ^check-import-graph needs:js,tests after:structure-tools-decide,layering who:claude done:2026-12-21
    Started with --force: only ^structure-tools-decide holds it, and Curt's choice is recorded there (2026-12-21).
    scripts/structure.mjs declares what each src/ area may import (LAYERS, ENTRIES) and refuses backward, package, vendor and cyclic imports; runs in npm run check
  - [x] Check for copied code, same-name helpers and repeated regex or format literals in npm run check ^check-duplication needs:js,tests after:structure-tools-decide,shared-validate,shared-formats who:claude done:2026-12-21
    Started with --force: only ^structure-tools-decide holds it, and Curt's choice is recorded there (2026-12-21).
    scripts/structure.mjs: jscpd at 50 tokens (the 8 copied blocks left were removed), repeated patterns, same-name helpers and format names; none allowed
  - [x] Check line length, statements per line and file size, with a ratchet for files not yet split ^check-density needs:js,tests after:structure-tools-decide who:claude done:2026-12-21
    Started with --force: only ^structure-tools-decide holds it, and Curt's choice is recorded there (2026-12-21).
    scripts/structure.mjs: ESLint max-len 160, one statement per line, 400 lines, held by scripts/structure.baseline.json, whose counts only fall; also unused and undefined names
  - [x] Replace the storage-prefix regex in tools/check.mjs with a parsed check ^check-storage-parsed needs:js,tests after:structure-tools-decide who:claude done:2026-12-21
    Started with --force: only ^structure-tools-decide holds it, and Curt's choice is recorded there (2026-12-21).
    An ESLint selector refuses any localStorage or sessionStorage mention outside core/storage.js; the shell now uses the facade. The regex for consumer apps stays, as they have no parser
  - [x] Prove each new check with a fixture that must fail it, in npm test ^check-fixtures needs:tests after:check-import-graph,check-duplication,check-density who:claude done:2026-12-21
    tests/structure.test.js: small src/ folders that each check must refuse, plus one that must pass
  - [x] Run the new checks in CI and the release workflow, and refuse a release that fails them ^release-structure-gate needs:js after:check-fixtures who:claude done:2026-12-21
    Runs in npm run check (CI unit job) and release:prepare; release.yml's release job needs that CI run. tests/release-gate.test.js keeps it so
