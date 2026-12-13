# Services, Slice C: P2PMFA and notjustme.us

Status 2026-12-06 (America/Chicago): **plan only; the owner accepted N1–N5 as recommended.
Nothing is built, filed in another repository, pushed or released.** Target: kit **0.7.0**, after 0.6.0 (still prepared, not
released) ships unchanged. Remote state below was read on 2026-12-06 from local checkouts:
P2PMFA `main` (`6ccbc3b`), not-just-me `origin/main` (`40ed2db`; the local checkout is behind
at `283d9c2`), devicebasedauth.org (DBA) `main` (`fa3e22c`) and its unmerged `codex/p2pmfa-*`
branches. Nothing was checked live.

## Goal

A Fragment Kit app can work with the two "more than one person" services:

| Service | What an app can do in Slice C |
| --- | --- |
| P2PMFA circle gates (DBA B19) | A paid kit action (HashBin publish, cronly run, subetha send, …) on an account the user protected with their circle waits for that circle's quorum and minimum wait. The app shows the wait, survives reloads, and never sends the action twice |
| P2PMFA handoffs (app.p2pmfa.org) | "Check who sent this": open P2PMFA's request-bound check for the document being viewed. **Signed links:** a sender adds a P2PMFA presence signature for one paired recipient to a share link; the recipient verifies it in P2PMFA |
| notjustme.us (the vault) | **Request and track:** open a request under a secret's procedure, show its state, cancel it, and hand off to notjustme.us to approve. **Gate an action:** a paid kit action waits for a vault procedure. **Reveal:** receive a revealed short value for one use (N1) |

## Owner decisions (2026-12-06)

| Topic | Decision |
| --- | --- |
| Meaning of "support" | Kit apps use both services; the kit honours circle gates on its existing DBA calls; kit apps link out to both for checks and approvals. The P2PMFA and notjustme.us web apps do **not** become kit consumers in this slice |
| notjustme.us | Gate an action; request and track; reveal into the app |
| P2PMFA | Circle-gated actions; person-check handoff; signed shared links |
| Release and scope | Kit 0.7.0 against fakes, plus requests ("asks") to P2PMFA, notjustme.us and DBA for what they must add |

## Owner-accepted 2026-12-06 (N1–N5, as recommended)

| # | Question | Decision |
| --- | --- | --- |
| N1 | Reveal into the app breaks the services contract ("credentials, proofs and keys never reach the app origin"). Allow it? | Yes, narrowly (accepted): only through a notjustme.us-hosted frame (V-5 below), short values only, an app opts in with `notjustme.reveal: true`, consent names the app origin that will see the value, the value lives in memory for one callback and is never stored, logged, put in a URL, document, draft, report or the library. The vault already re-keys and marks the value for rotation after every reveal. Amend AGENTS.md and `docs/contracts.md` in the same commit as the C6 runtime change, not before. Use in place (decrypt/sign without reveal) replaces it once the vault's phase 5 exists |
| N2 | How is "gate an action on a vault procedure" enforced? | As a DBA gate: DBA already has a `webhook` gate kind; the vault answers it for a *procedure-only* secret (no value, only a procedure). The kit then sees one mechanism (`gate_pending`) for circles and vault procedures. Alternative: vault-signed approval tokens that each service (HashBin, cronly, subetha) verifies itself, which needs changes in every service |
| N3 | Pilot app | Pages Online, as in Slice A |
| N4 | How does a P2PMFA signature get back to the sender's app? | `postMessage` from the P2PMFA tab to its opener, at the exact origin the user saw on P2PMFA's screen, plus paste as the fallback. **Found 2026-12-06:** app.p2pmfa.org's COOP `same-origin` severs the opener, so only paste works unless the P2PMFA owner relaxes that header |
| N5 | Where does a signed link carry the signature? | In the fragment, after the document part, so it never reaches a server and never changes the CID. Readers ship in 0.7.0; the kit writes signed links only after every fleet consumer has shipped a reader for at least one minor release (same rule as `legacyWriter`) |

## Facts this plan depends on (read 2026-12-06)

- **Kit.** `src/connect/` follows DBA frame release 1.2. A `gate_pending` request waits the
  SDK's five minutes inside the frame, then ends with `gate_timeout`. Nothing in the kit
  survives a reload while a gate is pending. The ledger reserves cost at the click and has no
  notion of an operation that stays open for days.
- **DBA circle gates (B19).** Planned in `todo/p2pmfa_circle.md`: named circle roster, m-of-n,
  vetoes, server-time minimum waits that approvals cannot shorten, delayed weakening. Built on
  unmerged branches: `codex/p2pmfa-service-binding-checkpoint` (`ce3d7ec`, persistent service
  circle binding) and `codex/p2pmfa-frame-circle-policy` (`89c869e`, frame **1.3**: a capped
  `dba:circles:read` of one exact gate's aggregate policy). **Not deployed.** Circle waits
  (24 hours and more) are far longer than the frame's five-minute gate wait.
- **HashBin** has a local-only account-circle barrier (`codex/p2pmfa-binding-setup`, per
  P2PMFA's STATUS; that branch is not in the local hashbin.org checkout): once a
  HashBin account is bound to a circle, every publishing path needs a fresh circle decision.
  When that ships, the kit's existing HashBin publish through DBA becomes a gated operation.
- **P2PMFA** has no server. app.p2pmfa.org (live since 2026-12-02) keeps pair keys
  non-extractable in its own IndexedDB. Presence signatures (`spec/presence-v1.md`, draft) are
  ECDSA P-256 inside per-pair, per-direction AES-GCM envelopes; only the paired device can
  verify them. Its threat model says the tools never send a link that asks for a code. It has
  no inbound route for another app today.
- **notjustme.us** is phase 0–3, not deployed (F4, F5 are owner steps). DBA audience
  `notjustme.us` with actions `notjustme:request`, `notjustme:approve` and `notjustme:manage`;
  approve and manage require gates. API under `/api/v1/` (requests: open, get, list, cancel,
  release, rekey; statements). JSON replies send `access-control-allow-origin: *`, but nothing
  in `src/` or `witness/` handles OPTIONS or sets allowed headers, so a DPoP preflight from the
  DBA frame would fail. A requester
  opens a request with a fresh ephemeral key `E`; holders re-wrap their shares to `E`; the
  requester's browser reconstructs the value and **immediately re-keys** with
  `packages/core`, which must stay the only implementation. Approvals are device-signed
  statements made on notjustme.us (G6 pending). Use in place is phase 5, not started.

## Design

### Invariants (in addition to the services contract)

- Loading a link never contacts P2PMFA, notjustme.us or DBA, never opens a handoff, and never
  verifies a signature. A link that carries a signature shows only that it does.
- The kit never holds or verifies P2PMFA pair keys or signatures, never approves a vault
  request, and never shows "verified" for something it did not verify. Results of a P2PMFA
  check or verification stay on app.p2pmfa.org.
- A gate is enforced by DBA or the vault, never by the kit. The kit has no client-side "gate"
  for local actions; that would be advice, not protection, and is out of scope.
- Pending operations store only non-secret ids: the DBA gate request id, an operation digest,
  the idempotency key, times. Never the request body. On resume the app supplies the body
  again (from its document or draft) and the kit checks it against the digest.
- Handoffs open fixed origins (`https://app.p2pmfa.org`, `https://notjustme.us`) from a click,
  in a new tab, with `noopener` except where N4 needs an opener. They carry at most a CID, a
  request id or a signature token, never a name, a code or document text.

### Kit: gated operations (`connect/gated.js`)

Any paid call may come back `gate_pending`. The kit turns it into a **pending operation**:

- `services.pending.list()`, `.get(id)`, `.resume(id, body)`, `.cancel(id)`, `onChange(cb)`.
  Each item: service, operation, short name, digest, `state` (`waiting`, `ready`, `done`,
  `denied`, `vetoed`, `expired`, `cancelled`, `uncertain`), `notBefore`, `expiresAt`, and
  what is still missing as the frame reports it (for example "2 of 3 approvals").
- Stored in prefixed localStorage (`<prefix>:services:pending`), bounded (at most 20, oldest
  finished first), shared across tabs with a storage-event lock so only one tab resumes.
- Budget: the reservation made at the click stays held while waiting and is released on
  denial, veto, expiry or cancel. A resumed send reuses the original idempotency key, so a lost
  reply never charges twice; an unknown result is `uncertain` and offers a read-only check,
  never a resend.
- Quotes: when frame 1.3+ and a known gate are available, the quote also shows the circle's
  aggregate policy (quorum, minimum wait) before the click, using the capped
  `dba:circles:read`. Otherwise it says "this account may need approval from others".
- UI: a "Waiting for approval" list in the connect panel; text only; times in the user's zone.
- **Needs DBA frame 1.4** (ask D-1) for real resume. Against frame 1.2/1.3 the kit still
  records the operation and shows `gate_timeout` honestly, with "try again" as a fresh quote.

### Kit: notjustme.us client (`connect/notjustme.js`)

Config: `services.notjustme: { routes: ['dba'], actions: ['request'], reveal: false, budget }`.
No `approve` or `manage` from a kit app; those stay on notjustme.us.

- `requests.open(secretId, {purpose}, {confirmedCost})` → `{digest, state}`; `requests.get`,
  `requests.list(secretId)`, `requests.cancel`. Purpose is plain text, at most 280 characters,
  shown to approvers by the vault. Responses are bounded and rendered as text.
- `handoff.approve(secretId, digest)` opens notjustme.us at the request's page.
- State is polled while the app is open (at most once a minute) and on open; no push in this
  slice (vault notices go to notjustme.us's own service worker).
- Secrets an app may touch are chosen by the user at consent and carried as DBA grant
  resources `secret:<id>` (ask V-3); the kit refuses others before sending.
- **Reveal (N1, later phase):** `reveal(secretId, digest, onValue)`
  through a vault frame (ask V-5), never through DBA's frame. `onValue` gets a string once;
  the kit keeps no reference, and the value is never passed to storage, logs or reports.

### Kit: P2PMFA handoffs (`connect/p2pmfa.js`, UI only)

- **Check who sent this:** a button beside a loaded document opens
  `https://app.p2pmfa.org/#/check` with the document's CID (ask P-1). P2PMFA lets the user pick
  the pair and binds its request-bound challenge to the CID.
- **Share signed:** opens `#/sign-link` with the CID; P2PMFA lets the user choose one paired
  recipient and returns a bounded `P2PMFA-LINK1.` token (N4). The kit appends it per N5.
- **Open a signed link:** core `parse()` returns the token opaquely (bounded length, strict
  alphabet; malformed → the link fails visibly per the URL contract). The UI says "This link
  carries a P2PMFA signature — verify it in P2PMFA" and opens `#/verify-link` from a click.
- No config beyond `p2pmfa: { check: true, signedLinks: true }`; no network from the kit.

### Asks: DBA

- **D-1 Frame 1.4, durable gates.** On `gate_pending`, return a gate request id, `not_before`,
  `expires_at` and a summary of what is missing; `resume(id)` re-sends an identical request
  (same body hash and idempotency key) once the gate allows it; `cancel(id)`. The frame keeps
  nothing secret on the app's behalf beyond what it already keeps.
- **D-2** Merge and deploy B19 C1–C4 and frame 1.3 (already planned there).
- **D-3** Confirm a `webhook` gate can wait for days and carry the protected request's digest
  to the webhook, so the vault can bind its procedure request to it (N2).

### Asks: notjustme.us

- **V-1** OPTIONS/CORS for frame requests: exact allowed headers (`Authorization`, `DPoP`,
  `DBA-Confirmation`, `Content-Type`, `Idempotency-Key`), tested cross-origin.
- **V-2** Show approvers the requesting app's origin (from the credential's `requested_by`).
- **V-3** Honour DBA grant resources `secret:<id>` for `notjustme:request`.
- **V-4** Procedure-only secrets answering a DBA `webhook` gate (N2), with the protected
  request's digest bound into the vault request.
- **V-5** (N1) A versioned embeddable requester frame on notjustme.us, modelled on DBA's
  `spec/frame.md`: per-embedder consent, makes `E`, collects shares, reconstructs, re-keys with
  `packages/core`, and posts the value once to the exact embedder origin.
- Owner steps already listed there: F4, F5 (audience registration), staging deploy.

### Asks: P2PMFA

- **P-1** Inbound `#/check` that accepts an optional CID, never asks for a code because of the
  link, and lets the user choose the pair.
- **P-2** `spec/link-v1.md`: a `P2PMFA-LINK1.` token (presence-v1 envelope binding CID, expiry
  and direction for one pair), with vectors in WebCrypto and the Python reference; `#/sign-link`
  and `#/verify-link`; the return path in N4; disclosure statement updated.

## Phases

Open work from this plan is tracked in [TASKS.md](../TASKS.md).

| # | Repo | Work | Depends on |
| --- | --- | --- | --- |
| C0 | kit | ✅ N1–N5 accepted 2026-12-06. ✅ Draft contract written 2026-12-06: "Services, Slice C" in `docs/contracts.md` (pending operations, `services.notjustme`, P2PMFA handoffs, signed-link fragment). Draft only; not implemented | — |
| C1 | DBA, vault, P2PMFA | ✅ Filed 2026-12-06: not-just-me STATUS K1–K5 `todo/fragment_kit.md` (= V-1…V-5; K5 needs that repository's owner decision), pushed as `4496892`; P2PMFA STATUS FK1–FK2 `todo/fragment_kit_links.md` (= P-1, P-2), pushed as `642dcab`; DBA B20 `todo/fragment_kit_slice_c.md` (FK1–FK3 = D-1…D-3), local commit `c20d175`, plus FK4 (manifests naming notjustme.us, found in C3) as `ebc4f4f`, **not pushed** (a push to DBA `main` deploys production) | C0 |
| C2 | kit | 🟨 Built on `main` 2026-12-06: `src/connect/gated.js`, `services.pending`, budget ids, the "Waiting for approval" list. Updated the same day to DBA's frame 1.4 as built (`2e79bdd`, `ea3a878`): `durable: true` requests, `gate_status`/`gate_cancelled` replies, at most 8 per origin; `/frame/v1.4/` is an opt-in `services.dba.frame` (`DURABLE_DBA_FRAME`), default still 1.2. Tested against a fake frame that follows DBA's built frame, not against DBA itself. Not released; live use needs DBA to deploy 1.4. The circle-policy quote (frame 1.3) is not built yet. The prepared 0.6.0 must be cut from `536d063`, before C2 | C0 |
| C3 | kit | 🟨 Built on `main` 2026-12-06 against a fake vault: `src/connect/notjustme.js`, `createRequestsPanel`, fixture app `testing/fixtures/notjustme-app/`. Drills only; opening is not quoted and not resumable (the vault does not deduplicate opens). Apps with notjustme connect with plain grants because DBA manifests name only sibling sites: new ask DBA FK4. Live use needs notjustme.us K1 (CORS preflight), K2 (purpose/origin shown) and K3 (`secret:<id>` resources) | C0 |
| C4 | kit | 🟨 Built on `main` 2026-12-06: `config.p2pmfa`, `src/connect/p2pmfa.js` (`check`, `verify`, `sign`, `pasteToken`), `createP2pmfaNotice`, and the signed-link reader in `src/core/url-state.js`; fixture app `testing/fixtures/p2pmfa-app/`. `check` targets P2PMFA FK1 as built there (`#/check?cid=`, full 94-character CIDs only, so documents of 64 bytes or less cannot be checked); not deployed. `verify`/`sign` routes and the token format follow this draft until P2PMFA FK2 writes `spec/link-v1.md`; adjust then. The writer stays C9 | C0, P-2 spec |
| C5 | DBA, vault, P2PMFA | P2PMFA: 🟨 FK2 built 2026-12-06 (`spec/link-v1.md`, `#/sign-link`, `#/verify-link`, vectors), pushed as `9092198`, not deployed; FK1 built earlier, not deployed. Finding: app.p2pmfa.org's COOP `same-origin` severs the opener, so N4's `postMessage` return cannot work; paste is the only path, and the kit's `sign` no longer aborts when the tab looks closed. not-just-me: 🟨 K1 (CORS preflight) and K3 (`secret:<id>` resources; a secret-scoped app credential may only list/open drills/get/cancel requests) built 2026-12-06 (`c014f6a`, `de8d44b`, `97e975f`), pushed to not-just-me `main`, not deployed to production. K2 is blocked: plain-grants credentials carry no app origin, asked of DBA as B20 FK5. A frame credential with no resources looks like the person's own device to the vault, so (owner decision 2026-12-06) the kit now requires `services.notjustme.secrets` and always asks for `secret:<id>` resources. K4 waits on DBA FK3; K5 on the vault owner. DBA: 🟨 FK5 built 2026-12-06 (`a83a875`, local, not pushed: pushing DBA main deploys production): approved frame enrollments carry a signed `requested_by` origin claim, which unblocks not-just-me K2 once deployed. FK1 built 2026-12-06 (`7690f58`, `7f40c07`, local, not pushed): frame release 1.4 at `/frame/v1.4/`, opt-in `request {durable: true}` answering `pending`, then `gate_status`, `resume` (frame-side method/URL/body-hash match, original `Idempotency-Key`) and `cancel_gate`; an approval must be used within five minutes. 1.3 (B19 circle read) stays on its branch. The kit speaks 1.4 (C2). FK3 sized, not built (gate entries wait at most one day; the webhook event lacks method and body hash). FK4 blocked on an owner decision: manifests' combined budgets need joined, spend-reporting sites, and notjustme.us is neither | C1 |
| C6 | kit | Reveal through the vault frame, with the AGENTS.md and contract amendment | V-5 |
| C7 | kit | Demo, `npm run demo`, docs, 0.7.0 candidate; release only after gates pass and 0.6.0 is out | C2–C4 |
| C8 | pages | Pilot: pin, panels, live acceptance on the canonical origin with real circles and a real vault (owner steps, small real spend recorded in `rollout-status.md`) | C5, C7 |
| C9 | kit | Signed-link **writer**, one minor after every consumer reads them | C4 in the fleet |

C2, C3 and C4 can run in parallel; C5 runs in the other repositories.

## Still to verify during the work

- DBA: whether the SDK's gate wait can be resumed by id today, or only by re-sending.
- notjustme.us: whether vault request
  pricing exists before its phase 7; until it does, the kit treats opening a request as free and
  records any cost the reply reports.
- Browsers: a cross-origin vault frame's storage and WebAuthn use under third-party storage
  partitioning (Safari, Firefox); `postMessage` to an opener after cross-origin navigation.

## Not in this slice

The P2PMFA and notjustme.us apps adopting kit modules; the kit approving vault requests or
holding pair keys; client-side gates on local actions; use in place (vault phase 5);
push notifications for gate or vault state changes.

## Acceptance

- Kit: `npm test`, `npm run check`, `npm run test:browser` (report each browser that actually
  ran), `npm run demo` regenerated. Tests show that loading any link, including a signed one,
  makes zero requests and opens nothing; that a pending operation survives reload and resumes
  once without a second charge; that denied, vetoed and expired operations release their
  reservation; that pending storage holds no bodies; that handoff URLs carry only a CID, id or
  token; and that a revealed value never reaches storage, logs, reports
  or URLs.
- Each service: its own suites plus a joined test through the frame (circle wait, vault
  procedure gate, signed link round trip between two P2PMFA devices).
- Status describes actual remote state. A prepared release or deploy is not a published one.
