# Fragment Kit

Follow the ecosystem principles in PRINCIPLES.md. Declared deviations are listed at the end.

The work list is TASKS.md (see "Work tracking").

Work directly on main and commit often, in small, focused commits, unless asked to do
otherwise. Do not create a feature branch or pull request unless asked.

Buildless native ES modules; Node 22.12+ for tooling and tests. Do not add a production
bundler. Document adapters and execution isolation belong to consumers.

Fix the shared definition, never a local copy. If a helper, pattern, format name or limit is
needed in a second place and has no shared definition, create one first, then use it in both.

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

None open.

## Work tracking

Work is tracked in [TASKS.md](TASKS.md), a
[Tasklines](https://github.com/curtcox/todo/blob/82743030a7407ae35a89abcde853a261e8251a09134b2a2c74a07f55ff42eede/docs/formats/tasklines.md) list:
the only record of what is done, in progress and left.
Archived finished tasks are in [TASKS-done.md](TASKS-done.md); move them there only with `tl archive`, when asked.
Plans in `todo/` hold the design; their tasks link to them.
Run the command line as `npx --yes github:curtcox/todo#82743030a7407ae35a89abcde853a261e8251a09134b2a2c74a07f55ff42eede` (below as `tl`).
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

- When the owner answers a decision task in a session, tick it and quote the answer. "Not now"
  is an answer too: `tl defer REF --until DATE`, or `--after NAME` for what it waits for.
- `[/]` means someone is working on it now. When work stops, release it and say what is left.
- Put notes in single quotes, or the shell replaces `$` and backquotes.
- Never tick a task assigned to someone else, or tagged `#external`; add a note
  instead. Tasks needing secrets, dashboards, payment or legal decisions are
  `who:curt`: prepare what can be prepared in code, then say what is left.
- Never use `--force` to get past a refusal without saying why in a note.
- Steps within one session stay in the session's own todo list, not here.
- Never put secrets in the list. Name what is needed: `needs:"npm token"`.
- CI runs `tl check --strict`, so the list must stay free of warnings.
