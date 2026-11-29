# Services contract (draft, not implemented)

This is the target contract for `src/connect/`; nothing below exists yet. It
lives here, not in `docs/contracts.md`, because that file ships in the released
v0.5.0 manifest and demo pin. It moves into `docs/contracts.md` as a "Services"
section in the first commit that bumps the kit past 0.5.0 to implement it. The
plan is `todo/services_plan.md` (Slice A); the frame protocol is
devicebasedauth.org's `spec/frame.md`.

Import `src/connect/index.js` explicitly; the ordinary kit entry never imports it.
Without `config.services`, no services controls, frame, popup, notification prompt,
push subscription or request are created. Loading a link never contacts
devicebasedauth.org (DBA), cronly or subetha, and never schedules, runs, sends or
subscribes. A document may carry a job definition or message draft; only an
explicit user action applies it.

`config.services` is validated by `validateServicesConfig`; invalid configuration
throws. `dba.frame` must be exactly `https://devicebasedauth.org/frame/v1/` (or
an HTTP loopback URL for development). `cronly` and `subetha` each take `routes`
(only `['dba']` in this version), `namespaces` and `actions`. cronly actions are
a subset of `read`, `run`, `change`; `prose` and `secrets:write` are refused.
subetha actions are a subset of `publish`, `subscribe`, `notify`; `notify`
needs `subscribe` and `subetha.push`. `deployments` maps exact HTTPS deployment
bases to `{dba?:boolean}` with the same longest-match rule as AI; unmatched
deployments get no services. `budget` takes `day` and `month` USD caps.
There is no fallback between routes; a failed route shows its error.

Namespaces default to `[config.slug]` and match
`^[a-z0-9]+(-[a-z0-9]+)*$` (no `_`, no `--`, no leading or trailing hyphen); a
slug that does not match requires explicit `namespaces`. `'*'` means the whole
account and needs `wholeAccount:true`. Names an app passes are short names in
the same grammar. The client maps them, and refuses any name outside a declared
namespace before sending:

| Service | Full name | Grant resource |
| --- | --- | --- |
| cronly job | `<ns>--<name>` (cronly names are `[a-z0-9-]{1,64}`) | `job:<ns>--*` |
| subetha topic | `@<handle>/<ns>_<name>` (`<handle>` from the linked account) | `@me/<ns>_*` (needs subetha to resolve `@me/`) |

Separators that never occur inside a namespace keep `pages` from matching
`pages-pro`. Servers enforce the same grants; the client check only fails earlier.

`await createServices({config,type,href?,budget?})` exposes `status`,
`connect`, `disconnect`, `forget`, `quote`, `cronly`, `subetha`, `push`,
`destroy`. Creation does no network work and creates no frame. The frame is
created on the first `connect()`, which must be called from a user action.
Before `connect`, the consent dialog lists exact service origins, the
namespaces, the actions, the budget and that requests go through DBA. Recovery
deployments (`dba:false` by default) show why services are unavailable; an app
that enables DBA there gets the frame's shared-origin warning.

Credentials, DPoP proofs and device keys never reach the app origin: the frame
holds them and makes requests on the app's behalf over a MessagePort (frame
protocol v1). The client checks the exact frame origin, bounds message sizes and
in-flight requests, and never puts service data in URLs, documents, drafts, the
library, reports or logs except non-secret ids (job names, run ids, topic names,
message ids, the push endpoint id). An unlinked service account yields a typed
`not_linked` error naming the service; the UI opens that service's linking page
from a click and never automates linking.

`services.cronly` exposes `jobs.list()`, `jobs.get(name)`,
`jobs.save(name,definition,{confirmedCost})`, `jobs.pause(name)`,
`jobs.resume(name)`, `jobs.remove(name)`, `run(name,input,{confirmedCost})`,
`runs.list({job?,before?,status?})`, `runs.get(id)` and `explainCron(text)`.
`services.subetha` exposes `send(name,message,{confirmedCost})`,
`subscribe(names,{since?,signal,onMessage})` (NDJSON over fetch through the
frame), `poll(names,{since?})`, `get(id)` and `ack(id)`. The last seen message id
per topic is kept in prefixed localStorage so opening the app catches up.

Every paid call is quoted first (cronly `/api/quote` or `dry_run=1`, subetha
`X-Dry-Run: 1`) and needs a user-confirmed `confirmedCost`; the call reserves
that amount against the kit budget (the `src/ai/budget.js` ledger in prefixed
storage) before sending. The ledger is a guard; the DBA grant's
`spend_usd_per_month` and the services' own caps enforce. Responses are bounded
before decoding. Job results, messages and push payloads are untrusted text:
rendered as text, never HTML, never run, never navigated to, and applied to a
document only by explicit action. Errors never echo response bodies.

`services.push` exposes `status()`, `enable({confirmedCost})` and `disable()`.
`enable` must be called synchronously in a click: it requests notification
permission, reads subetha's VAPID key, subscribes the app's own service worker,
and registers a device-owned `webpush` endpoint for the namespace topics through
the frame (`subetha:notify`). Only the endpoint id and topic list are stored, in
prefixed localStorage. `disable` unsubscribes and deletes the endpoint. Apps
import `src/offline/sw-push.js` after `sw-core.js`. It holds no credentials and
never contacts the frame. It shows text-only notifications (no icon, image,
actions or message URLs; `push.notification` is `'generic'` by default, showing
only the topic, or `'text'`), and on click focuses or opens the app at its scope
root and hands over the message id without putting message content in a URL. The
page then fetches and acks the message. iOS delivers Web Push only to installed
web apps.
