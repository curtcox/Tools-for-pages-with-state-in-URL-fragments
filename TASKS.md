# Fragment Kit: work

The work list for this repository, in [Tasklines](https://github.com/curtcox/todo/blob/82743030a7407ae35a89abcde853a261e8251a09134b2a2c74a07f55ff42eede/docs/formats/tasklines.md):
the only record of what is done and what is left. Finished tasks move to [TASKS-done.md](TASKS-done.md).
The plans in [todo/](todo/) hold the designs, decisions
and evidence: [master_plan.md](todo/master_plan.md), [ai_plan.md](todo/ai_plan.md),
[library_plan.md](todo/library_plan.md), [services_plan.md](todo/services_plan.md) and
[p2pmfa_notjustme_plan.md](todo/p2pmfa_notjustme_plan.md). [rollout-status.md](todo/rollout-status.md)
records releases and client rollouts. Agents: see "Work tracking" in [AGENTS.md](AGENTS.md).

Kit v0.9.0 is published (2026-12-15) and adds strict DBA frame checks for the P2PMFA ID app. The
[2026-12-08 rollout](todo/rollout-v0.8.1.md) pinned v0.8.1 on all twelve clients' `main` branches and
recovery origins. See ^slice-c-writer below for the 2026-12-27 live pins. v0.10.0 (2026-12-19) adds named documents, and v0.11.0 (2026-12-19) bug reports from errors; both are for Todo so far. v0.12.0 (2026-12-23) adds problem reports to an app's owner, for every client. v0.12.1 (2026-12-23) fixes what they keep of a broken document. v0.12.2 (2026-12-23) fixes a race in a contract test; no client was moved to it.

- @curt Owner can:decide,review,release,secrets,ops,legal
- @claude Coding agent can:js,css,html,tests,docs
- @dba devicebasedauth.org, in ../device-based-auth
- @hashbin HashBin, in ../hashbin.org
- @p2pmfa P2PMFA, in ../P2PMFA
- @notjustme notjustme.us, in ../not-just-me

## Shared tools

From the master plan's "Phases". v0.1.0 was tagged at phase 8.

## AI

- [-] Measure the coverage still unverified: native Safari, GPU and on-device R comparisons, other R providers ^ai-unverified needs:ops who:curt
  Listed in todo/ai_plan.md; nothing there is represented as passed.
  Reviewed 2026-12-27. The fleet acceptance receipt still lists native Safari, GPU/on-device comparisons and additional-provider live acceptance as unverified. The recent Kit CI WebKit job covered Playwright WebKit on Linux.
  Owner 2026-12-31 (asked in session): close the small device checks and say in the docs what has not been tried on real hardware. A bug report reopens it.

## Services

Slice A (todo/services_plan.md): cronly and subetha through devicebasedauth.org. Released in 0.7.0,
since 0.6.0 was tagged but never published.

- [ ] A6: verify the Slice A deployments and live DBA embedder acceptance ^services-a6 who:claude
  Not checked live when this list was made (2026-12-12). cronly one-time runs are live since 2026-12-06.
  Verified 2026-12-27. DBA frame v1.2, cronly /health at 17fc052 and SubEtha /v1/health returned HTTP 200. Cronly L14 records the historical $5 deposit and paid runs, and its work list records a live tally settlement on 2026-12-13. Deposits now belong in tally. DBA S16 still lists live acceptance with a real Cronly or SubEtha embedder.
  Owner 2026-12-31 (asked in session): agents may do this, production steps included. Limits: at most $25 in total across all repositories, from credit already there; never add money; no test that trips the emergency brake; the owner approves sign-ins. Hand back what only the owner can do.
- [ ] A7: Pages Online pilot: pin, panels, push, browser tests with fakes, deploy, live acceptance on the canonical origin ^services-a7 after:services-a6
  Verified 2026-12-27. Pages main c605aef and its GitHub Pages recovery site pin v0.12.1. pages.hashbin.page still serves v0.7.0. Both deployed configs omit services, and Pages main does not wire the services entry point into its app, so the pilot remains open.

Slice B (todo/services_plan.md, rewritten 2026-12-21): HashBin through DBA, and direct routes that sign in with DBA.

- [ ] HashBin uploads through DBA (`connect/hashbin.js`) ^services-hashbin-dba
  - [ ] HashBin S24 owner steps ^hashbin-s24 who:hashbin #external
    Reviewed HashBin main 62ee47d on 2026-12-27. S24 records funded operator setup and a signed revocation-webhook test. Live DBA device acceptance is still open, and production circle activation still has owner setup in the upstream task.
  Kit side is built (src/connect/hashbin.js, since 0.7.0); left: HashBin S24, then live acceptance.
- [ ] Direct routes: `connect/oauth.js`, cronly as an OAuth resource server, subetha public PKCE clients ^services-direct
  - [x] Revisit D2, since subetha's sign-in is now DBA OIDC, and refresh Slice B ^slice-b-d2 needs:decide who:curt done:2026-12-16
    Owner 2026-12-16 (asked in session): DBA is the direct sign-in route for both cronly and subetha, not Clerk. Work: ^slice-b-plan
  - [x] Rewrite the Slice B plan around DBA sign-in for cronly and subetha ^slice-b-plan needs:docs who:claude done:2026-12-21
    todo/services_plan.md, Slice B, from the sibling repositories' local main: DBA already signs in static apps, but both services take its token only on /mcp and it cannot be limited to an app's names, so service work comes first.
  - [ ] Decide whether to build the direct route now or hold it until the Pages Online pilot shows a need ^services-direct-go who:curt needs:decide after:services-a7 start:2027-07-01
    Reviewed 2026-12-27. Slice B still recommends deferring the direct route until A7 demonstrates a need. The recorded choice of DBA as sign-in provider did not settle the go-ahead.
    Curt chose “Wait for the Pages Online pilot and proceed only if it demonstrates a need.” Record the pilot evidence before starting the direct route.
    Owner 2026-12-31 (asked in session): put off to 2027-07-01, since it waits on other work or a public launch. Agents may do the work it waits for before then.
  - [ ] DBA: apps ask for resources as well as actions, and the token carries them ^direct-dba-resources who:dba after:services-direct-go #external
    Reviewed DBA main b792efa on 2026-12-27. Connector consent and grants still carry site actions and spending limits. OAuth resource URLs identify the service, and the connector consent reviewed has no job or topic resource field.
  - [ ] cronly and subetha: accept that token on the namespaced REST routes, with CORS ^direct-service-routes who:claude after:direct-dba-resources
    Reviewed 2026-12-27. cronly main 17fc052 and SubEtha main b8c2c76 still restrict DBA connector tokens to /mcp in src/auth/dba.js and workers/api/src/connector.ts, respectively.
    Owner 2026-12-31 (asked in session): this is code, so it is Claude's. It still waits for the go-ahead in ^services-direct-go.
  - [ ] Kit: connect/oauth.js, contract, fakes and browser tests ^direct-kit after:direct-dba-resources
    Verified 2026-12-27. src/connect/oauth.js is absent and src/connect/config.js still accepts only the dba frame route. The planned direct transport remains pending the DBA grant design.

Slice C (todo/p2pmfa_notjustme_plan.md): P2PMFA and notjustme.us. C2–C4 are in 0.7.0.

- [ ] C5: the other repositories' asks ^slice-c-asks
  Tracked in each repository's own TASKS.md.
  - [ ] DBA B20: manifest support for notjustme.us (FK4) ^slice-c-dba who:dba #external
    Verified 2026-12-27. DBA main b792efa records FK1, FK2, FK3 and FK5 deployed on 2026-12-13. Production frames v1.4 and v1.5 returned HTTP 200. FK4 remains blocked on notjustme.us joining and reporting spend, which DBA B20 ties to vault audience registration and billing.
  - [ ] not-just-me: vault and witness deployment (F4) and DBA audience registration (F5) ^slice-c-notjustme who:notjustme #external
    K1 and K3 are implemented upstream. Vault F4/F5 remain open.
    K2 is complete on not-just-me main (f576d64). Approvers see the DBA-signed requested_by origin and it is recorded in the audit entry.
    K4 is complete on not-just-me main (db9984f). Procedure-only vault requests bind approvals to the protected action and answer DBA with signed callbacks. Verified 2026-12-27 in [CI run 52125414022](https://github.com/curtcox/not-just-me/actions/runs/52125414022), including unit tests, Chromium, local smoke and both Worker dry runs. The staging deployment workflow was skipped (52125414240). F4/F5 remain open.
  - [x] P2PMFA: FK1–FK2 ^slice-c-p2pmfa who:p2pmfa #external done:2026-12-27
    Verified 2026-12-27. Upstream main 59febbd records FK1/FK2 built and deployed. The live app.p2pmfa.org/js/routes.js matched that main and contains check, sign-link and verify-link. The live document-check screen opened in Chromium.
  P2PMFA FK1 and FK2 are deployed. C5 remains open for vault and witness deployment, DBA audience registration, and DBA FK4.
- [-] C6: reveal through the vault frame, with the AGENTS.md and contract amendment ^slice-c-reveal who:claude
  - [ ] notjustme.us V-5 (upstream K5 was cancelled) ^notjustme-k5 who:notjustme #external
    Owner withdrew the frame on 2026-12-16. Slice C no longer depends on it.
    Confirmed 2026-12-27 in upstream main 22e7704, TASKS-done.md. notjustme.us archived K5 as cancelled under the 2026-12-16 owner decision.
  Owner 2026-12-16 (asked in session): notjustme.us will not build the reveal frame (its K5), so no secret is revealed into another origin. Drop the reveal from this plan
  Applied the owner decision to the Slice C plan. The published contract and validation message are tracked together in ^vault-reveal-contract.
- [ ] C8: Pages pilot with real circles and a real vault; small real spend recorded in rollout-status.md ^slice-c-pilot needs:ops who:curt after:slice-c-asks start:2027-07-01
  Verified 2026-12-27. Pages main and both public Pages configs omit services and p2pmfa. Vault deployment, DBA audience registration and FK4 remain open. The real circle and vault pilot has no live acceptance receipt in rollout-status.md.
  Owner 2026-12-31 (asked in session): put off to 2027-07-01, since it waits on other work or a public launch. Agents may do the work it waits for before then.
- [ ] C9: signed-link writer, one minor after every consumer reads signed links ^slice-c-writer after:slice-c-pilot
  Live pin audit 2026-12-27. All twelve recovery sites showed a pin newer than the v0.7.0 reader release (eleven on v0.12.1, Audio on v0.8.1). Eleven reachable canonical sites showed v0.7.0. notebook.hashbin.page did not resolve from this environment. These are HTML pin checks. The pilot remains open and src/core/url-state.js still rejects writing signed links.
- [x] Align the vault reveal contract and validation message with the owner decision in the next Kit release ^vault-reveal-contract needs:js,docs,tests who:claude done:2026-12-27
  Keep reveal:false and omission compatible. Reject true without promising a future frame, remove C6 and V-5 from docs/contracts.md, and regenerate the demo under a new version to preserve the v0.12.2 pin.
  Contract and config error keep vault values on their origin. Unreleased v0.12.3 demo generated; v0.12.2 matches its tag. Unit 484 pass; check and file sizes pass; Chromium, Firefox, WebKit, Pixel 7 and iPhone 14: 362 pass, 3 skipped.
  v0.12.3 published on 2026-12-27 at 14:04:13 UTC from main commit ad9f92bee8150ca2f2f02875fa23311f97704efd. Kit CI 52119082899 and release run 52119440607 passed unit, Chromium, Firefox and WebKit. Release assets matched SHA256SUMS and the Pages demo manifest. Pages run 52119082882 deployed successfully, and a live Chromium edit and URL reload passed. The v0.12.2 tag and pin match the prior release.

## Ecosystem principles

One task per declared deviation's plan (AGENTS.md, "Deviations from PRINCIPLES.md"). When a task is
done, remove its deviation from AGENTS.md in the same commit.

- [x] Draft the shared 256t export bundle format ^export-bundle-format who:claude needs:docs,tests done:2026-12-30
  Curt chose “Draft the shared format now, then adopt it in SubEtha once approved.” Draft the data-only manifest and access rules under PRINCIPLES.md §3.1.1a. Use references to standalone exports and synthetic test fixtures from two services.
  Drafted spec/export-bundle.md and a data-only parser, with verified synthetic SubEtha and todospace exports and rejection vectors. Repository checks, 488 unit tests and 362 browser checks passed. Review is tracked separately.
- [x] Approve the shared export bundle format and access rules ^export-bundle-format-review who:curt needs:decide after:export-bundle-format done:2026-12-31
  Owner 2026-12-31 (asked in session): approve version 1 as drafted, sealed entries included; how decryption keys are shared is left for later.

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

## Structural checks

Tools in the build and release that would have flagged what "Architecture and DRY" fixes
([architecture_plan.md](todo/architecture_plan.md), "Tools to evaluate").

- [x] Make the build and release catch structural duplication, density and backward imports ^structure-checks needs:js,tests done:2026-12-27
  - [x] Survey tools that would have flagged each 2026-12-20 finding, with a pick per finding in the plan ^structure-tools-survey needs:docs who:claude done:2026-12-21
    Trial results and a pick per finding are in todo/architecture_plan.md
  - [x] Choose which tools to adopt as pinned dev dependencies and which checks stay custom ^structure-tools-decide needs:decide who:curt after:structure-tools-survey done:2026-12-27
    Curt chose 2026-12-21: ESLint + jscpd as pinned dev dependencies, with espree; import graph, helper names, regexes and format names stay custom, in scripts/.
    Recorded the owner’s 2026-12-21 decision. Verified exact dev pins ESLint 10.17.0, jscpd 5.4.4 and espree 11.2.0, with custom import graph, helper-name, regex and format-name checks in scripts/structure.mjs.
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
  All eight parts complete. npm run check passed with zero files above density limits. All eight focused structure and release-gate tests passed.
- [x] Contract test: wait for the address to change, not 350 ms ^contract-url-race needs:js,tests who:claude done:2026-12-23
  url-identity.spec.js:36 failed twice on a slow runner in PythonOnline. Poll until the address differs from the one before the edit. Goes with the next kit version, since a release pins its tests.
  Released in v0.12.2 (run 51498072243). With address writes slowed by 1 s in Chromium, the old test fails and the new one passes.
- [x] Bump @playwright/test to 1.66.1 or later ^playwright-bump needs:js,tests who:claude done:2026-12-23
  Goes with the next kit version: package.json is in the pinned release, so the bump alone fails npm run check. From Dependabot's PR 13, closed 2026-12-23, which will not propose 1.66.1 again; its browser tests passed in all three engines.
  Released in v0.12.2 (run 51498072243: unit, Chromium, Firefox, WebKit).

## Diagnostics

- [x] SubEtha releases its diagnostics client (its ^diag-client) ^diag-ready who:subetha #external done:2026-12-27
  SubEtha's client is on its main and live (fda618b, 2026-12-23); its reports.js is what v0.12.0 vendors
  Verified 2026-12-27: https://subetha.us/sdk/v0.1.0/reports.js returned HTTP 200 as JavaScript (16,583 bytes), exposed the diagnostics API and matched the SHA-384 SRI in https://subetha.us/sdk/manifest.json. The live bundle differs from the pinned Fragment Kit build in 11 minified identifier tokens.
  Scope-aware comparison on 2026-12-27 confirmed that all 11 token differences are minifier-style renames of five local bindings (vendored to live: I→B, M→I, j→M, q→j, B→q). Espree and ESLint scope analysis confirmed identical syntax after renaming and the same binding targets at all 976 reference sites across 138 scopes. Replaying the 11 substitutions reproduced the live bytes exactly. The vendored pin and its integrity entry were preserved.
- [x] "Report a problem" for every app that uses the kit ^diag-kit needs:js,docs,tests who:claude after:diag-ready done:2026-12-23
  Owner decisions 2026-12-22. An app sends a log only when the person agrees: they press "Report a problem", or accept the offer made after an error. They see exactly what will be sent first. Tokens, keys and message contents are always removed. Reports are encrypted on the sender's device; only the topic's owner, and agents the owner gives a read-only key, can read them. Everyone can report, signed in or not. An unpaid user can send 5 reports an hour and 20 a day from one device; a report sent in parts counts once.
  Wraps SubEtha's client: a button and panel, an offer after an uncaught error or a failed kit action, a hook for an app's own steps, and a setting for the app's topic (none in a fork until its owner sets one). Nothing loads from another origin until the person opens it. The address's fragment holds the document, so it is never recorded. Tests with a fake relay; a contract check that an app without a topic shows no button. Release it, then the apps' own ^diagnostics tasks can start.
  Released in v0.12.0 (run 51374984905: unit, Chromium, Firefox, WebKit). testing/contract/problem-reports.spec.js with a fake relay that opens the sealed report; docs/bug-reports.md. A topic applies only at the addresses listed with it, so a fork has none.
- [x] Add problem reporting to PRINCIPLES.md ^diag-principle needs:docs who:claude after:diag-kit,diag-principle-approve done:2026-12-27
  Every app and service offers it, on the terms above (§10). Propose the text for the owner to approve before it lands.
  Text proposed 2026-12-23 in todo/diag_principle.md; it lands once ^diag-principle-approve is done.
  Added the approved text verbatim to PRINCIPLES.md §10 and its decision row to §15. Verified both passages against todo/diag_principle.md and ran npm run check.
- [x] Approve the problem report text for PRINCIPLES.md ^diag-principle-approve who:curt needs:decide done:2026-12-27
  The proposal is todo/diag_principle.md. Change anything, or say yes.
  Owner approved the text in todo/diag_principle.md as written.
- [x] Problem reports: leave out the message when the document can't be read; load QR code only when used ^diag-kit-fix needs:js,tests who:claude done:2026-12-23
  Released in v0.12.1 (run 51423490297: unit, Chromium, Firefox, WebKit). tests/problem-reports.test.js covers a document that throws, is empty or isn't ready, and that the panel imports no QR code at startup.
- [x] Say in the docs what has not been tried on real hardware: native Safari, GPU and on-device R comparisons, and other R providers ^untested-hardware who:claude needs:docs done:2026-12-31
  Owner 2026-12-31 (asked in session): close the small device checks and say in the docs what has not been tried on real hardware. A bug report reopens it.
  Done 2026-12-31: README.md, "Not tried on real hardware".
