# Services: cronly and subetha through devicebasedauth.org first, then HashBin and direct routes

Status 2026-12-06 (America/Chicago): **the kit's services entry point follows frame release 1.2, cronly main, subetha main and hashbin.org (uploads and personal aliases), tested against fakes only; committed locally on the kit's `main`, not pushed, tagged or tested live.** Kit 0.6.0 is prepared, not released. The sites' own deployment state is in `docs/implementation-status.md` and was not checked live.

Status 2026-11-28 (America/Chicago): A0–A4 implemented and committed locally in each repository; nothing pushed, deployed, tagged or tested live.
Revised from the 2026-11-22 plan. Remote state below was read on 2026-11-28 from each
repository's local `main` (`STATUS.md`, README, docs and source). It was not checked
live, and the services may have moved on since.

## Goal

A Fragment Kit client app can use cronly and subetha **through devicebasedauth.org
(DBA)**. That is **Slice A**, the first thing delivered:

| Service | What an app can do in Slice A |
| --- | --- |
| cronly (cronly.org) | Schedule jobs (create, edit, pause, resume, remove), run jobs, view job results |
| subetha (subetha.us) | Send messages. Receive messages while the app is open, **and when it is closed, through Web Push** |

**Slice B** adds HashBin publishing through DBA, and direct routes (no frame) for cronly and
subetha that sign in with DBA. The pilot app is still
**Pages Online**.

## Decisions

### Owner-confirmed 2026-11-28

| Topic | Decision |
| --- | --- |
| Order | Slice A (the DBA route for cronly and subetha) first. Slice B (HashBin through DBA, direct OAuth) comes later |
| Receiving | Live while the app is open, catching up from the last seen message on open, **plus Web Push** so messages notify while the app is closed |

### Owner-confirmed 2026-11-22, still in force

| Topic | Decision |
| --- | --- |
| Where DBA device keys live | In a new **DBA-hosted frame** on devicebasedauth.org. The app never holds a device key, credential or DPoP proof. It asks the frame to make requests over a MessagePort, with consent per app origin |
| Isolation | Chosen by the app's code and config, not by the user. By default an app gets its own namespace (`<slug>`). An app can declare shared namespaces when its purpose needs them. Consent screens show what was requested, and the server enforces it |
| D1 | Any origin may embed the frame, with per-origin consent and per-origin keys |
| D3 | Recovery origins (`curtcox.github.io`): DBA off by default. An app may turn it on, and consent then warns that the credential is shared by every app on that origin |
| D4 | subetha namespaces use the topic pattern `@handle/<prefix>_*`, with no change to the topic grammar |
| D5 | Pilot cronly actions are HTTP first; JS only after cronly opens public JavaScript |
| D6 | The user's DBA account pays for each app origin's enrollment, at approved prices shown on the approval page |
| D2 (Slice B) | Replaced 2026-12-16: devicebasedauth.org is the direct sign-in route for both cronly and subetha, not Clerk. See [Slice B](#slice-b) |

## Facts this plan depends on (read 2026-11-28)

- **Origins.** Canonical apps each have their own origin
  (`https://pages.hashbin.page/`). Recovery copies all share
  `https://curtcox.github.io/`. `*.hashbin.page` apps are one site, so
  third-party storage partitioning puts all of them in one partition.
- **DBA.** Live. **Payments open since 2026-11-25** (`DBA_LAUNCH_APPROVED=true`);
  the Terms still need legal review (DBA L11, owner). Browser SDK is at
  `/sdk/v1.4.0/` and keeps a non-extractable P-256 key in IndexedDB on the origin
  that runs it, one key per `new DBA({name})`. Credentials are JWS + DPoP with
  server nonces. Grants support `resources`. The site sends
  `frame-ancestors 'none'` on every page. **No frame exists yet.**
- **cronly** (S5 🟨, code deployed). Accepts DBA device credentials
  (`cronly:read|run|change|prose|secrets:write`, `cronly:session`). Requests
  with `Authorization: DBA` get `Access-Control-Allow-Origin: *`, and DPoP
  preflights are allowed from any origin. **Job-scoped grants now work**
  (`resources: ["job:pages--*"]`) for `GET/PUT/DELETE /api/jobs/<name>`,
  `POST …/run`, `pause`, `resume`, triggers and `GET /api/runs?job=<name>`.
  They grant **nothing** for the job list, unfiltered runs, run details
  (`GET /api/runs/:id`), actions, action tests or MCP. Production is
  prelaunch: a real deposit and paid HTTP/JS runs are still owner steps (L14),
  and the owner deferred signed-in DBA acceptance.
- **subetha** moved to **`https://subetha.us`** and now has DBA support (PLAN D5,
  DBA S15 ✅ with live acceptance 2026-11-28). The DBA audience is `subetha.us`,
  actions `subetha:publish` and `subetha:subscribe` with topics as resources
  (`@alice/*`, `@alice/doorbell`), and `subetha:session` for sign-in. A subetha
  account links one DBA account over OIDC, and linking needs the account's
  admin. Its OPTIONS handler still sends `access-control-allow-headers: *`,
  which per Fetch does **not** cover `Authorization`. Topic scopes allow only
  `*`, an exact topic, or `@handle/*`. Supports `X-Dry-Run: 1` estimates.
- **subetha Web Push.** The relay sends RFC 8291/8292 pushes (VAPID public key
  from `GET /v1/config`). A browser registers its push subscription with
  `POST /v1/endpoints` (`kind: "webpush"`) and then `POST /v1/subscriptions`
  per topic. Both need **admin**, so a DBA device credential cannot register
  push today. Push payloads are trimmed to fit and marked `truncated: true`;
  the full message is fetched by id. Gone subscriptions (404/410) are dropped.
- **Kit.** `src/offline/` already registers a classic service worker
  (`sw-core.js`, prefixed caches). There is no `src/connect/` yet.

## Design (Slice A)

### Kit: a separate opt-in entry point

`src/connect/index.js` is a new entry point. Like AI, the ordinary kit entry never
imports it. Without `config.services`, the kit creates no frame, popup, control,
request, notification prompt or push subscription.

**Invariants** (these follow AGENTS.md's rules for AI and HashBin):

- Loading a link never contacts DBA, cronly or subetha, and never schedules, runs,
  sends or subscribes to anything. A document may *carry* a job definition or a
  message draft, but only an explicit user action applies it.
- Credentials, proofs and keys never reach the app origin at all; they stay in
  the frame. Nothing service-related goes into URLs, documents, drafts, the
  library, reports or logs except non-secret ids (job names, run ids, topic
  names, the push endpoint id).
- Before consent, the app shows where data goes: exact service origins, the
  namespaces, the actions, the budget, and that the request goes through DBA.
- Every paid call (cronly save, run or test; subetha send; turning on push) is
  quoted first with the service's dry run or quote and needs an explicit click.
  The kit's ledger (reusing `src/ai/budget.js`, prefixed storage) is only a
  guard. The services enforce the real limits: the DBA grant's
  `spend_usd_per_month`, cronly's account budget and subetha's caps.
- Every response is bounded before decoding. Job results and messages are
  untrusted text: rendered as text, never as HTML, never run, never navigated
  to, and applied to a document only by explicit action.
- Host access uses exact origin allowlists (`https://devicebasedauth.org` for
  the frame; `https://cronly.org` and `https://subetha.us` as audiences; loopback
  for development). There is **no silent fallback** between routes. A failed
  route shows its error.

**Config** (`validateServicesConfig`, beside `validateAiConfig`):

```json
"services": {
  "dba":     { "frame": "https://devicebasedauth.org/frame/v1/" },
  "cronly":  { "routes": ["dba"], "namespaces": ["pages"], "actions": ["read", "run", "change"] },
  "subetha": { "routes": ["dba"], "namespaces": ["pages"], "actions": ["publish", "subscribe", "notify"],
               "push": { "notification": "generic" } },
  "deployments": { "https://pages.hashbin.page/": {}, "https://curtcox.github.io/pages/": { "dba": false } },
  "budget": { "day": 0.25, "month": 2 }
}
```

`namespaces` defaults to `[slug]`; anything else is the app's deliberate choice
and consent shows it. `"*"` means the whole account and needs an explicit
`"wholeAccount": true`. `routes` accepts only `"dba"` in Slice A; Slice B adds
`"direct"`. cronly never gets `prose` or `secrets:write` from a kit app. `push`
is present only if the app wants Web Push; `notification` is `"generic"`
(default: "New message in <topic>") or `"text"` (the message title and body).

**Modules**

| Module | Role |
| --- | --- |
| `connect/config.js` | Validation described above |
| `connect/dba.js` | Lazy frame and MessagePort client for DBA frame protocol v1. Checks the exact frame origin. Shows the frame's own panel whenever user activation is needed (enrollment, linking, gates, consent), as the AI host does |
| `connect/transport.js` | `request({service, method, path, body, signal, stream})` through the frame. Applies size and time limits; parses errors without echoing bodies |
| `connect/cronly.js` | `CronlyClient`: `jobs.list()`, `jobs.get(name)`, `jobs.save(name, definition)` (quote first, then `PUT /api/jobs/:name`), `jobs.pause/resume/remove`, `run(name, input)` (`dry_run=1` quote, then a confirmed run), `runs.list({job, before, status})`, `runs.get(id)`, `explainCron`. Names jobs `<ns>--<name>` (cronly names share the slug alphabet, so a single hyphen would let `pages-*` match `pages-pro-…`) and refuses names outside the declared namespaces |
| `connect/subetha.js` | `SubEthaClient`: `send(topic, message)` (`X-Dry-Run` estimate first), `subscribe(topics, {since, signal, onMessage})` over a fetch NDJSON stream through the frame, `poll(since)`, `get(id)`, `ack(id)`. Remembers the last seen message id per topic in prefixed localStorage so opening the app catches up. Bounds each message. Uses topics `@handle/<ns>_<name>` |
| `connect/push.js` | Turn Web Push on and off (below). Page side only |
| `offline/sw-push.js` | Opt-in classic worker script that apps import after `sw-core.js` to handle `push` and `notificationclick` (below) |
| `connect/ui/*` | Connect/consent dialog. **Jobs panel:** job list, editor (cron text with `explainCron` preview, next fire times, budget), Run now, Pause/Resume, Remove, run history and a result viewer. **Messages panel:** compose, inbox, topic picker, "Notify me when closed". All text-rendered, 44 px targets, inside the shell's More dialog or tabs |

**First connection.** The user's DBA account must be linked to their cronly
and subetha accounts. Both services already link over DBA OIDC, from the
service's own site, with its admin. When a request fails because the account
isn't linked, the panel says which service and opens that service's linking
page from a click. The kit never automates linking.

### Web Push (receiving while closed)

- **Turning it on** is one explicit click on "Notify me when closed":
  1. `Notification.requestPermission()` inside the click.
  2. Read `vapid_public_key` from subetha's `GET /v1/config` (through the frame).
  3. `registration.pushManager.subscribe()` on the app's own service worker.
  4. Through the frame, with a DBA credential that holds `subetha:notify`:
     register the push subscription as a device-owned endpoint and subscribe
     it to the app's namespace topics. The quote (delivery price and any
     endpoint rent) is shown before the click that confirms it.
  5. Keep only the endpoint id and topic list in prefixed localStorage. The push
     subscription itself stays in the browser.
- **Turning it off** unsubscribes locally and deletes the endpoint through the
  frame. Revoking the DBA credential also removes it (subetha change below).
- **The service worker** (`sw-push.js`) has no credentials and never reaches
  the frame. On `push` it bounds and parses the envelope and shows a
  notification with **text only**: no icon, image, actions or URLs taken from
  the message. With `"generic"` it shows only the topic. On
  `notificationclick` it focuses or opens the app at its own scope root and
  passes the message id over `postMessage` (or as a one-shot prefixed
  `sessionStorage` entry). It never opens the message's click URL and never
  puts message content in a URL. The page then fetches the full message
  (trimmed payloads, E2EE topics) and acks it through the frame.
- **Limits, shown in the UI:** iOS/iPadOS deliver Web Push only to installed
  web apps (16.4+). A recovery origin has DBA off by default, so push is off
  there too. Notifications show on lock screens, so the default is `"generic"`.

### devicebasedauth.org: the embeddable frame (new feature, unchanged design)

- Serve `/frame/v1/` (immutable versioned bytes with published hashes, like
  `/sdk/v1.4.0/`) with `frame-ancestors *`. Every other page keeps `'none'`.
- **Protocol v1** over a transferred MessagePort: `hello` (exact parent origin
  from the `message` event), `status`, `connect({audiences, grants})`,
  `request({id, method, url, headers, body})` returning streamed `head`,
  `chunk` and `end`, `abort(id)`, `disconnect`, `forget`. Request ids, message
  sizes and the number of in-flight requests are all bounded. Long-lived
  streams (subetha subscribe) are allowed, bounded in number per origin.
- **One key per embedding origin** (`new DBA({name: parentOrigin})`). Revoking
  one app's credential leaves other apps alone. The dashboard labels the
  device by app origin and browser.
- **Enrollment from a frame.** The enrollment request records the embedding
  origin (new `requested_by` field; `return_origin` stays devicebasedauth.org).
  The approval page shows it prominently along with the price (D6). The approval
  popup opens from a click inside the frame's own panel.
- **Request policy.** `url` must be on an audience the credential names, at
  that audience's registered exact origin (`https://cronly.org`,
  `https://subetha.us`; later `https://hashbin.org`). Nothing else is
  reachable. The frame adds `Authorization: DBA`, DPoP and confirmation,
  answers nonce challenges and `gate_pending` (its panel shows the wait), and
  never returns the credential or proofs to the app.
- **Storage.** Partitioned per top-level site, further split per origin by
  `name`. Optionally ask for Storage Access (`indexedDB`). Where storage is
  unavailable, use a session-only key and say so.
- **Shared origins.** On `https://curtcox.github.io` the frame cannot tell apps
  apart; consent must say the credential is shared by every app there (D3).
- Spec `spec/frame.md` with conformance tests; docs page "Static web apps";
  pricing note (each app origin enrolls its own device and pays issue and renew
  prices). Register `subetha:notify` in the subetha.us catalog (below).

### cronly (new features)

1. **Job-scoped grants reach lists and results.** Today a grant limited to
   `job:pages--*` cannot list its jobs or open a run. Add: `GET /api/jobs`
   (and `?prefix=`) filtered to the granted prefixes; unfiltered
   `GET /api/runs` filtered the same way; `GET /api/runs/:id` allowed when the
   run's job matches; `/api/quote` and `dry_run=1` allowed for jobs that match.
2. **Jobs a scoped grant can save.** Confirm a job-scoped grant can save a job
   with an inline HTTP action. If actions must be named, add `action:<name>`
   resources with the same prefix rule.
3. **Results shape.** `GET /api/runs/:id` returns a bounded, documented shape
   (status, timing, cost, truncated output text, content type), so app viewers
   need nothing else. OpenAPI and `llms.txt` updated.
4. **Optional: completion to subetha.** A job's HTTP action may publish to a
   subetha topic, using a subetha token the user stores as a cronly secret in
   cronly's own UI. With Web Push, an app then hears about finished runs while
   closed. Documented as a recipe, not required.
5. **Docs:** "Browser apps" guide (frame route, namespaces, quotes, errors).
6. **Owner steps that block live use:** real deposit and paid HTTP run (L14),
   signed-in DBA acceptance (deferred by the owner), and public JavaScript
   before the pilot uses JS actions (D5).

### subetha (new features)

1. **CORS.** Replace `allow-headers: *` with an explicit list:
   `Authorization, DPoP, DBA-Confirmation, Content-Type, Idempotency-Key,
   X-Dry-Run` and the signed publish headers. Expose cost headers. Test
   preflights from another origin. (Needed even through the frame, because the
   frame's origin is devicebasedauth.org.)
2. **Namespace resources (D4).** Accept `@handle/<prefix>_*` in DBA grant
   resources, `validateScopes`, `scopeAllows` and publishable tokens. A kit
   slug never contains `_`, so `pages_*` never matches `pages-pro_*`. Also
   resolve `@me/` in DBA resources to the linked account's handle, so the
   frame can request a grant before the app knows the handle (verify the
   current resource grammar first).
3. **`subetha:notify` for DBA devices.** A new action that lets a device
   register a `webpush` endpoint **owned by that device** and subscribe it only
   to topics within its `subetha:subscribe` resources. It reaches no other
   endpoint kind and no admin route. The endpoint is deleted when the DBA
   credential is revoked, when the device deletes it, or when the push service
   answers 404/410. Dry run gives the delivery price and any endpoint rent.
4. **Docs:** "Static web apps" (DBA through the frame, namespaces, Web Push for
   DBA devices), OpenAPI regenerated, conformance vectors for the new resource
   pattern, README status row.

### Pilot: Pages Online (Slice A)

- Upgrade the pin to the new kit release, with its usual browser gates.
- **Jobs panel.** A page document may include a `cronly` section with a job
  definition (cron text, an HTTP action, an input sample). It is shared with the
  link but only *applied* by Save to cronly. Run now, Pause/Resume, Remove, and
  run history with results. Namespace `pages`.
- **Messages panel.** Send to and subscribe to `@handle/pages_<name>`, with
  "Notify me when closed". Pages Online's existing service worker imports
  `sw-push.js`.
- The live preview iframe gets **no** service access.
- DBA route on the canonical origin only (recovery origin off, D3).
- Live acceptance needs real accounts and spends real (small) money. Each paid
  step is an explicit owner action, recorded with spend in `rollout-status.md`.

## Slice B

Rewritten 2026-12-21 for the owner's 2026-12-16 decision: devicebasedauth.org (DBA) is the direct
sign-in route for both cronly and subetha, not Clerk. The facts were read that day from the local
`main` of each repository (DBA `50478a23`, cronly `9ea850d`, subetha `5e397a2`), not checked live.

### HashBin through DBA

Built. `src/connect/hashbin.js` uploads with `POST /api/content` through the frame, checks the CID
locally, and handles personal and shared names. The frame carries at most 1 MiB, so larger documents
keep using `HashBinStore`. What is left is not kit work: HashBin's S24 owner steps, then live
acceptance.

### Direct routes: what exists

"Direct" means the app calls cronly.org or subetha.us itself, without the DBA frame.

| Piece | Today |
| --- | --- |
| Signing in a static app | DBA has it: `/oauth/authorize` and `/oauth/token` with PKCE for public clients, which register at `/oauth/register` or publish a client metadata document. The token endpoint answers any origin |
| What the app gets | A *connector token*: a bearer token (`at+jwt`) for one site, up to an hour, with the actions the owner allowed and a monthly limit, plus a refresh token that rotates |
| Where cronly takes it | On `/mcp` only (`403 connector_token_mcp_only`), without CORS |
| Where subetha takes it | On `/mcp` only (`403`, `connector_mcp_only`) |
| Limiting it to an app's names | Not possible: an app's grant holds actions and a monthly limit, never resources such as `job:<ns>--*` or `@me/<ns>_*` |
| Plain OIDC sign-in at DBA | Gives an ID token that says who signed in, for a registered audience. It is not a key to either service |
| Service sessions after DBA sign-in | cronly's `crs_` session and subetha's `admin` token reach the whole account. An app must never get one |

So no kit code can start: a token the kit could get today would be refused by both services' REST
routes. The service work comes first.

### Direct routes: design

1. **DBA** lets a client ask for resources as well as actions, shows them at consent and puts them in
   the token's grant. Ideally the token is bound to a key (DPoP), so a copied token is useless.
2. **cronly and subetha** accept that token on the REST routes a namespaced device credential reaches
   (`docs/browser-apps.md` in cronly, `docs/static-web-apps.md` in subetha), and on no others. Resources,
   monthly limits and revocation are enforced as for a device. CORS allows the app's request.
3. **Kit**: `src/connect/oauth.js`, a second transport beside the frame with the same `request` surface,
   so `cronly.js`, `subetha.js`, the paid-call guard and the panels do not change.
   - `routes: ["dba", "direct"]` in the app's config turns it on; the app's code picks the route, never a
     silent fallback from one to the other.
   - The popup opens synchronously in the click that follows the kit's own consent dialog. State and PKCE
     verifier are single-use; the callback is checked for exact origin, `state` and `iss`.
   - The access token lives in memory only. The refresh token is dropped, so a reload signs in again.
     Nothing goes to storage, URLs, documents, drafts, reports or logs.
   - The granted actions and resources are read back and compared with what was asked, as for the frame.
   - Off on recovery origins (D3), which every app there shares.
4. **Contract**: `docs/contracts.md` says credentials never reach the app origin. The direct route changes
   that for this route alone, so the contract and the consent text must say so.

Waiting requests (gates), Web Push and streaming are checked per service before the route claims them.

### Direct routes: is it worth it?

The frame already gives both services to any app, and keeps credentials off its origin, which is the
stronger position. The direct route adds a way in for browsers that block or clear third-party frame
storage, and requests over the frame's 1 MiB. No app has asked for either yet. The suggestion is to hold
it until the Pages Online pilot (A7) shows a need; the owner decides (`^services-direct-go`).

### Phases (Slice B)

| # | Repo | Work | Depends on |
| --- | --- | --- | --- |
| B0 | owner | Go ahead now, or hold until the pilot shows a need | — |
| B1 | DBA | Resources in app consent and tokens; decide on key binding | B0 |
| B2 | cronly | Accept the token on namespaced REST routes, with CORS | B1 |
| B3 | subetha | The same for topics, with CORS | B1 |
| B4 | kit | `connect/oauth.js`, contract, fakes, browser tests showing that no token is stored and that links contact nothing | B1's token format |
| B5 | owner | Live acceptance, with spend recorded | B2–B4 |

## Phases (Slice A)

Open work from this plan is tracked in [TASKS.md](../TASKS.md).

| # | Repo | Work | Depends on |
| --- | --- | --- | --- |
| A0 | kit, DBA | ✅ drafted 2026-11-28: kit services contract (now the "Services" section of `docs/contracts.md`, from 0.6.0) and DBA `spec/frame.md` (S16) | — |
| A1 | DBA | ✅ local (`acf57fb`…`f8c6980`, S16): frame v1, `requested_by`, registry seed v4 with `subetha:notify` (topic resources), docs, tests (Playwright: Chromium only). Not pushed; push deploys production | A0 |
| A2 | cronly | ✅ local (`8bc26c0`…`7db649e`): `GET /api/jobs?prefix=`, scoped runs and run details, scoped quotes, bounded `result`, `docs/browser-apps.md`. Saving a job also needs `action:<ns>--*`; scoped actions must be HTTP without var/secret templates. STATUS S5 not yet updated (owner's uncommitted edits there) | — |
| A3 | subetha | ✅ local (`adcc4e1`…`9161d0d`): explicit CORS, `@handle/<prefix>_*` and `@me/`, `subetha:notify` device endpoints (migration 0019), `GET /v1/whoami`, docs. Needs VAPID keys set before push delivers | — (live use needs A1's catalog entry) |
| A4 | kit | ✅ local (`ca06eec`…`3bc39e5`): 0.6.0 prepared, contract in `docs/contracts.md`, `src/connect/`, `sw-push.js`, fakes, demo panel. Browsers run: Chromium, WebKit, Pixel 7, iPhone 14; Firefox did not launch on this Mac | A0; can run alongside A1–A3 |
| A5 | kit | Demo (Fragment Notes: optional connect panel against fakes in CI), `npm run demo`, contracts/migration/tooling docs, release candidate; a published release only after gates pass | A4 |
| A6 | services | Deploy A1–A3. Owner steps: cronly L14 deposit and paid run, DBA acceptance | A1–A3 |
| A7 | pages | Pin upgrade, panels, push, browser tests with fakes, deploy, live acceptance on the canonical origin | A5, A6 |

A1, A2, A3 and A4 can run in parallel in separate sessions, each in its own
repository.

## Still to verify during the work

- cronly: whether a job-scoped grant can save a job with an inline HTTP action
  (cronly item 2).
- subetha: the exact DBA resource grammar today, and whether `@me/` resolution
  fits it (subetha item 2).
- Browsers: Web Push from a service worker on an origin whose page embeds a
  third-party frame works the same as without it (expected: yes, the push
  subscription belongs to the app origin), and how each browser treats the
  frame's partitioned IndexedDB across restarts.

## Acceptance

- Kit: `npm test`, `npm run check` and `npm run test:browser` (report each
  browser that actually ran), with `npm run demo` regenerated. Tests show that
  loading any link makes zero service requests and creates no frame,
  notification prompt or push subscription; that no credential or proof
  reaches the app origin; that namespaces are refused client-side and
  server-side; that results, messages and push payloads are bounded and
  text-rendered; and that a notification click never navigates to a message URL.
- Each service: its own test suites plus cross-origin browser tests through the
  frame, including a Web Push round trip for a DBA device.
- Status describes actual remote state. A prepared release or deploy is not a
  published one.

Joined accounts J5 (2026-11-29): modern frame v1.1 connections now send one composite manifest with exact origin, declared service grants and combined budget; explicit v1 URLs retain legacy behavior. This is an unreleased 0.6.0 runtime change, not a published release. DBA owner approval selects metered daily/hourly monitoring.

J5 validation: 350 unit tests; static, offline and vendor-integrity checks; 178 browser contracts passed, 2 skipped, in Chromium, WebKit, Pixel 7 and iPhone 14. Firefox was not run. Browser tests used an isolated copy with fixture ports 18000/18001 because an unrelated server owns 8000; the isolated demo hashes were regenerated before the passing run. No production service or model was called.
