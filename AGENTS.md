# Fragment Kit

Follow the ecosystem principles in PRINCIPLES.md. Declared deviations are listed at the end.

The work list is TASKS.md (see "Work tracking").

Work directly on main and commit often, in small, focused commits, unless asked to do
otherwise. Do not create a feature branch or pull request unless asked.

Buildless native ES modules; Node 22.12+ for tooling and tests. Do not add a production
bundler. Document adapters and execution isolation belong to consumers.

Read docs/contracts.md before changing runtime APIs. Explicit URLs win over drafts;
invalid links fail visibly. Bound untrusted bytes before decoding and verify CIDs.
HashBin Publish must start synchronously in a click after SDK initialization, and
must never retain credentials on an app origin. Prefix all storage and cache names.
Preserve pinned vendor bytes and licenses; update vendor/integrity.json deliberately.

Run npm test, npm run check and npm run test:browser after runtime changes. Report
each browser that actually ran. Regenerate the pinned demo with npm run demo after
runtime changes. Never move release tags. Release and migration status must describe
actual remote state; a prepared artifact is not a published release or deployment.

AI is opt-in through its separate entry point. Loading links never calls a model,
downloads weights or spends money. Keys stay out of app-origin storage, URLs,
documents, drafts, reports and logs. Model output is bounded, strictly normalized,
text-rendered, and applied/run only by explicit user action. Reserve estimated
cost before every paid call and set maxTokens. Manifests, suites and reports are
data only; verify weight hashes on write/read and load only pinned kit engines.
Show data destinations before consent; host access uses exact origin allowlists,
per-app consent and budgets, with no silent connection fallback.

## Deviations from PRINCIPLES.md

From a full audit of this repository's `main` on 2026-12-13 (task `^audit-self`). §4 (pricing)
and the service-operation rules (§3.3.1–§3.3.3, §8.2, §8.3.1) do not apply: Fragment Kit is a
client library that runs no service and takes no payments.

- **§3.3.4, §3.2.3** The shared services' origins are fixed in code: the DBA frame must be one of
  devicebasedauth.org's frame releases (`services.dba.frame` accepts other URLs only on loopback
  HTTP), and cronly, SubEtha (including the push acknowledgement in `src/offline/sw-push.js`),
  HashBin's service account, notjustme.us and app.p2pmfa.org are constants in `src/connect/`. An
  app cannot point at a self-hosted instance of any of them. The DBA frame enforces the same
  origin list, so the change needs DBA's side too. Plan: configuration for each service origin,
  matched by the frame's allowlist. Task: `^service-origins`.
- **§6.4, §3.3.4** AI model manifests and evaluation reports (`src/ai/browser/manifest.js`,
  `src/ai/eval/load.js`) load from 256t.us and accept links only on 256t.us, 256t.org and
  hashbin.org; they ignore `config.hashbin`. Plan: pass the app's content base and allowed hosts
  from the AI client and UI. Task: `^ai-content-base`.
- **§10.1** Saving to HashBin, from the document panel and the feedback panel, shows size, price
  and retention but not that anyone with the CID or link can read the saved bytes. A report can
  carry logs, environment details, screenshots and the document. Plan: say so before approval.
  Task: `^publish-disclosure`.
- **§3.2.1, §3.2.3** `tools/vendor-sync.mjs` and `.github/workflows/kit-check.yml` fetch release
  manifests and tarballs from this repository's GitHub releases by a fixed URL, so a fork of the
  kit cannot serve its own releases to apps without changing code. Plan: take the release
  repository as an option or input, defaulting to this one. Task: `^release-source`.
- **§7.8, §7.9** `#r1.` callbacks, `256t-app.json` capability manifests and the registry are
  specified in `spec/` but not implemented; only the legacy `#hashbin_publish=` callback is
  built. Plan: implement them in a release, with their API in `docs/contracts.md`. Tasks:
  `^r1-callbacks`, `^app-manifests`.

## Work tracking

Work is tracked in [TASKS.md](TASKS.md), a
[Tasklines](https://github.com/curtcox/todo/blob/v0.1.0/docs/formats/tasklines.md) list:
the only record of what is done, in progress and left.
Plans in `todo/` hold the design; their tasks link to them.
Run the command line as `npx --yes github:curtcox/todo#v0.1.0` (below as `tl`).
Use it instead of editing the list by hand when it can make the change: its edits are read back and refused if anything else would change.

1. At the start, `tl next --who claude` lists what you can do (a hook prints it).
   `tl show REF` explains a task.
2. Before working on a listed task, claim it: `tl start REF --who claude`. Commit
   the claim on its own.
3. Add a note for the next session only when there is something it needs:
   `tl note REF "…"`, one line.
4. Finish with evidence, in the commit with the work: `tl done REF --note "…"`.
   Or give it back with a reason: `tl release REF --who claude --note "…"`. Name
   the task's `^id` in the commit message.
5. New work found along the way: `tl add "Title" [fields]`, with `after:` or
   `needs:` if it waits on something. Don't start it unless asked.

- Never tick a task assigned to someone else, or tagged `#external`; add a note
  instead. Tasks needing secrets, dashboards, payment or legal decisions are
  `who:curt`: prepare what can be prepared in code, then say what is left.
- Never use `--force` to get past a refusal without saying why in a note.
- Steps within one session stay in the session's own todo list, not here.
- Never put secrets in the list. Name what is needed: `needs:"npm token"`.
- CI runs `tl check --strict`, so the list must stay free of warnings.
