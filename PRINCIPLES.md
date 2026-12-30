# Principles of the 256t ecosystem

This document defines the philosophy and the shared mechanisms of the **256t ecosystem**:
static web apps whose state travels in URLs, the shared services they rely on, Fragment Kit
(the client adapter to those services) and Binfire (a browser built for these apps).

It is **normative**. The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are used as in
RFC 2119. It is written for two readers:

- **AI coding agents** working in any ecosystem repository: follow the rules, and when a rule
  and a task conflict, stop and ask instead of quietly deviating.
- **Maintainers**: the reasons are given so that new cases can be decided in the same spirit.

Every ecosystem repository's `AGENTS.md` links here and lists its declared deviations
([§13](#13-conformance-and-deviations)). Detailed wire contracts live in each project's own
specs (for Fragment Kit, [docs/contracts.md](docs/contracts.md)). This document says what
those contracts must achieve, not their exact bytes.

## Contents

1. [The ecosystem at a glance](#1-the-ecosystem-at-a-glance)
2. [Open source](#2-open-source)
3. [No lock-in](#3-no-lock-in)
4. [Tiny positive margin](#4-tiny-positive-margin)
5. [URL as mobile state](#5-url-as-mobile-state)
6. [Content addressing (256t)](#6-content-addressing-256t)
7. [Deep linking](#7-deep-linking)
8. [Shared services](#8-shared-services)
9. [Identity and authorization](#9-identity-and-authorization)
10. [Disclosure and revocation](#10-disclosure-and-revocation)
11. [AI](#11-ai)
12. [Fragment Kit and Binfire](#12-fragment-kit-and-binfire)
13. [Conformance and deviations](#13-conformance-and-deviations)
14. [Open questions](#14-open-questions)
15. [Decision record](#15-decision-record)

---

## 1. The ecosystem at a glance

| Layer | Members | Role |
| --- | --- | --- |
| **Apps** | livelier, PythonOnline, ManimOnline, AudioOnline, R, pages, GnuplotOnline, modl, sheets, apptron, notebooks, gripeline, … | Static pages. All document state is in the URL or in content-addressed storage. Most ecosystem growth happens here. |
| **Shared services** | devicebasedauth.org (DBA), cronly, HashBin, SubEtha, P2PMFA / notjustme.us | Generic services that provide what a static page cannot: identity, durable storage, scheduling, messaging, trusted verification. |
| **Infrastructure** | tally (the shared ledger), 256t (the content-addressing spec and resolver) | What the services are built on. Apps never call tally directly. |
| **Client adapter** | Fragment Kit (this repo) | Gives apps one consistent, safe way to use URL state, 256t content and the shared services. |
| **Client** | Binfire | A browser that makes these apps work better. It is never required ([§12](#12-fragment-kit-and-binfire)). |

The ecosystem has one test of success: **people use it because it is worth using.** Any
stickiness must come from value, never from making departure hard.

---

## 2. Open source

**Why:** users and developers can only trust "no lock-in" and "tiny margin" if they can read,
run and change everything.

- **2.1** Every ecosystem repository MUST include a `LICENSE` file with the MIT License.
  Specs, conformance vectors, pricing models and business documents are covered too.
- **2.2** Vendored third-party code MUST keep its original license and pinned bytes. Record
  each vendored file's integrity where the repo tracks it (for example `vendor/integrity.json`).
- **2.3** Nothing that a service needs in order to be reimplemented or self-hosted may be
  private, except secrets and personal data: code, schemas, prices, cost models and runbooks
  included.
- **2.4** Ecosystem repositories (apps, services, infrastructure, Fragment Kit, Binfire) SHOULD
  be public. A private ecosystem repository is a declared deviation. Repositories outside the
  ecosystem are out of scope.

---

## 3. No lock-in

**Why:** leaving, and mixing with other ecosystems, should be easy for users, developers and
operators alike. That covers infrastructure as well as data.

### 3.1 Users

- **3.1.1** A user MUST be able to export everything a service holds for them (content,
  balances and statements, jobs, topics, subscriptions, issued credentials and grants) in a
  documented, machine-readable format, without the operator's involvement.
- **3.1.1a** A user SHOULD be able to bundle every service's export into a single data-only
  composition manifest stored as 256t content, so that their whole footprint is one CID.
  Each service's export stands on its own. The bundle only references the exports and does
  not replace them.
- **3.1.2** App documents MUST be portable without any service: as a URL, a file or a 256t CID.
- **3.1.3** Apps and services SHOULD interoperate with widely used services such as GitHub and
  Google (sign-in links, import/export, Gists, Drive, Actions) wherever it costs little. Such
  integrations MUST be optional and MUST NOT become the only way in or out.

### 3.2 Developers and forkers

- **3.2.1** Every app published to GitHub Pages MUST be forkable and deployable to the fork's
  own Pages site with configuration changes only. Domains, origins, canonical hosts, registry
  entries and service endpoints are **configuration**, never hard-coded identity.
- **3.2.2** Deploying an app MUST NOT require secrets. An app that runs without its optional
  services MUST stay useful.
- **3.2.3** Domain names are an operational detail. This document does not rely on them, and
  no protocol may assume a particular operator's domain.

### 3.3 Infrastructure

- **3.3.1** Every service protocol MUST have a written spec and conformance vectors that an
  independent implementation can pass (DBA's `spec/`, SubEtha's `spec/vectors` and 256t's
  `rfc/` are the models to follow).
- **3.3.2** Provider-specific code (Cloudflare, Stripe, Clerk, Twilio, …) MUST sit behind
  adapter interfaces, as in DBA's `src/providers/`, so that a provider can be replaced
  without rewriting the service.
- **3.3.3** Every service MUST have a documented self-hosting guide and a runnable local mode
  that needs no third-party accounts.
- **3.3.4** Anyone MAY run their own instance of any service, and apps MUST be able to point
  at it through configuration.

---

## 4. Tiny positive margin

**Why:** pass as much value as possible to users, with just enough buffer to survive surprises
and at least nearly break even.

### 4.1 Prepaid, metered, reserved

- **4.1.1** Paid services are **prepaid**. There are no subscriptions and no bills after the
  fact. Money is integer **micro-dollars** (µ$) and is held in tally, so a user has one
  balance and gives each service an allowance from it.
- **4.1.2** Anything that costs money to provide MUST be metered and charged for.
  **Exception:** where metering would cost substantially more than a fixed charge that fully
  covers the unmetered use, the service MAY charge the fixed amount instead, or fold it into
  another price. Each such exception MUST be documented with the cost comparison.
- **4.1.3** Every paid action MUST **reserve its worst-case cost before it runs** and then
  settle to the actual cost. If the reservation fails, the action fails visibly (HTTP 402)
  and has no effect.
- **4.1.4** State costs rent: retained content, enrolled devices, open connections and similar
  standing costs are charged by time.
- **4.1.5** Because metering cost and provider prices differ by platform, **prices are
  platform-specific.** A self-hosted instance on different infrastructure MUST regenerate its
  prices from its own cost model rather than copy someone else's.
- **4.1.6** Every instance that takes payments, self-hosted ones included, MUST generate its
  prices from its own checked-in cost file with the same generator and the same CI margin
  checks. It MUST serve them at the standard machine-readable prices endpoint, labeled with
  the operator and the platform.
- **4.1.7** Provider usage data (for example Cloudflare's usage analytics and invoices) is used
  in two ways:
  - **Billing from usage reports (substitute).** For resources too cheap to meter per action,
    a service MAY charge accounts after the fact from the provider's own usage reports. That
    use MUST fall within a hold reserved in advance (4.1.3), so a user never owes more than
    they agreed to.
  - **Reconciling meters (supplement).** Every service MUST regularly reconcile its meters
    against the provider's invoice, and MUST treat any gap as underpricing to fix in the
    cost model.

### 4.2 The margin band

Margin is measured on **revenue kept after refunds and disputes**:

```
margin = (price × k − worst-case marginal cost) / (price × k)
```

`k` is the measured share of revenue kept after refunds and chargebacks (0.92 is the current
working value). Margin is measured per SKU, at every volume tier.

- **4.2.1** Floor: every SKU MUST have a margin of **at least 15%**. Services whose existing
  rules require more (DBA, cronly and HashBin use `price × 0.92 ≥ 1.5 × cost`) conform, and
  SHOULD lower prices toward the floor as their reserves fill (4.3.5).
- **4.2.2** Ceiling: no SKU SHOULD have a margin **above 50%**. Every SKU above the ceiling
  MUST be listed with its reason (for example "abuse deterrent" or "cost bound not yet
  measured") and a plan to bring it down.
- **4.2.2a** **Fixed costs are recovered by the top-up fee**, charged on top of card processing
  costs. Per-action margin covers the risk of variable costs and funds the reserve. Each
  service MUST publish its fixed costs and the top-up fee that covers them.
- **4.2.3** Prices MUST be generated from a checked-in cost model, and CI MUST fail when the
  floor is broken (SubEtha's `pricing/` is the model to follow). CI SHOULD warn above the
  ceiling.
- **4.2.3a** **One model, no legacy exceptions.** Existing prices that do not fit this model are
  changed, not kept as exceptions. A service MUST NOT keep a pricing unit, rounding rule or
  structure of its own that pushes SKUs outside the band or makes its prices harder to compare
  with the rest of the ecosystem.
- **4.2.4** Prices, cost models and the margin of each SKU MUST be public, and the live price
  list MUST be machine-readable (for example `GET /v1/prices`).

### 4.3 Surviving surprises

- **4.3.1** **Hard spending caps.** Every service MUST have provider-side caps or alerts so that
  a bug, abuse or a provider price change cannot push losses past the service's stated
  **loss budget** (HashBin's is about $500 a year). A service whose costs cannot be capped
  MUST NOT launch to the public.
- **4.3.2** **Fail closed on cost.** If a cost cannot be bounded, or a price is missing or
  stale, the operation MUST be refused (402 or 503) rather than risk a loss.
- **4.3.3** **Reserve target.** Each service MUST document a cash reserve target that is the
  sum of:
  - 12 months of fixed costs;
  - prepaid obligations still owed (for example retention that has been paid for but not yet
    served);
  - a chargeback buffer;
  - a buffer for bill spikes and incidents.

  HashBin's [`docs/business/reserve.org`](https://github.com/curtcox/hashbin.org/blob/main/docs/business/reserve.org)
  is the model, apart from its "unspent user balances" row, which it should drop. Unspent user balances are the users' money, held in tally. They are tracked
  separately and never counted toward the reserve.
- **4.3.4** **Publish the books.** Each service SHOULD publish its aggregate costs, revenue and
  reserve regularly, so anyone can check that the margin really is tiny.
- **4.3.5** **Quarterly price review.** Every quarter, each service reviews its published books.
  If the reserve is at or above target, the service lowers prices toward the floor, starting
  with the SKUs that have the highest margin. The review and its outcome are recorded in the
  repository, even when nothing changes.

---

## 5. URL as mobile state

**Why:** a URL is the most portable container there is. It goes through chat, email, QR
codes, bookmarks and history, and it needs no account.

- **5.1** An app's complete document state MUST be representable in its URL fragment, so that
  opening the URL reproduces the document exactly. Presentation flags MAY go in the query.
- **5.2** New links SHOULD use the shared versioned forms (`#v1.<payload>` or `#<CID>`) that
  Fragment Kit builds. Legacy forms that are live MUST keep loading.
- **5.3** An explicit URL always beats a draft, a default or local state. **Invalid links MUST
  fail visibly** and keep the current document. They MUST NOT silently open something else.
- **5.4** **Opening a link MAY run its code, and does nothing else.** An app MAY run the code a
  link carries as soon as it opens, but only inside the app's execution sandbox, and a link with
  `run=0` MUST open without running. Opening a link MUST NOT call a model, spend money, upload,
  schedule, send or subscribe, and the sandbox MUST keep the document's code from doing any of
  those or reaching credentials. Each of them starts only from an explicit user action.
- **5.5** Untrusted bytes MUST be size-bounded before decoding, and decoders MUST stop before
  unbounded expansion.
- **5.6** **Big state: offer a CID, never act silently.** The URL fragment is canonical. When
  state grows too large for comfortable sharing (messenger truncation, QR density), the app
  SHOULD offer to store it as 256t content and share a CID link, showing the cost, retention
  and destination before the user agrees. Apps MUST NOT upload automatically.
- **5.7** Secrets (credentials, keys, tokens) MUST NOT appear in URLs, documents, drafts or
  reports.

---

## 6. Content addressing (256t)

**Why:** a short, verifiable reference ("256t") can stand in for any amount of content, and
nobody has to trust whoever served the bytes.

- **6.1** Shared content is identified by its **256t CID**. Every read MUST verify the bytes
  against the CID (length prefix plus inline bytes or digest) before the content is used.
- **6.2** Verification MUST happen on every cache write and read, not only at download.
- **6.3** A CID proves integrity. It does not guarantee **retention**. Retention MUST be shown
  to the user, and a missing or expired item MUST fail visibly.
- **6.4** Retrieval providers (HashBin, a self-hosted 256t origin, the 256t.us fallback) are
  explicit configuration. No silent fallback between providers is allowed unless the provider
  order is declared and the content is verified anyway.
- **6.5** Converted or derived content has a new identity. The original CID and its provenance
  MUST be kept.

---

## 7. Deep linking

**Why:** every page should be able to use what every other page can do, so the suite works as
a whole without central coordination.

All four mechanisms below are supported. **Open-with by URL is primary**, and the others
build on it.

| Mechanism | Shape | Status |
| --- | --- | --- |
| **Open-with by URL** (primary) | App A builds app B's URL containing state (`#v1.…` or `#<CID>`), and B opens it. One-way. | Works today |
| **Return-URL callbacks** | A opens B with a return URL. B delivers the result in A's fragment as `#r1.…` ([§7.8](#78-return-url-callbacks-r1)). | Specified in [spec/r1-callbacks.md](spec/r1-callbacks.md). Fragment Kit's `main` implements it (`createCallbacks`, unreleased); HashBin still answers with the legacy `#hashbin_publish=` |
| **Embed protocol** | A embeds B's dedicated `/embed` view, using a versioned MessagePort protocol | Proposed ([CLIENT-REUSE.md §5](CLIENT-REUSE.md)) |
| **Capability manifests** | Each app serves `<base URL>.well-known/256t-app.json`, listed in a registry ([§7.9](#79-capability-manifests)) | Specified in [spec/256t-app.md](spec/256t-app.md); not served by any app yet |

- **7.1** Every app MUST accept its documents by URL, and SHOULD document its URL forms so
  other apps can build links to it.
- **7.2** A receiving app MUST treat incoming state as untrusted, validate it against its own
  schema, and reject unsupported types or versions visibly instead of stripping fields.
- **7.3** Callbacks MUST carry results in the fragment, MUST be checked against the request the
  app actually made (state or nonce), and MUST NOT carry credentials.
- **7.4** Embeds MUST use exact origin allowlists, bounded messages and a fresh session per
  document revision. An embed starts as a static preview or an explicit Load/Run, and gets no
  storage, network, camera, microphone or AI access merely because it is embedded.
- **7.5** Capability manifests, composition manifests, test suites and reports are **data
  only**. They never carry code, credentials, mutable engine URLs or hidden authority.
- **7.6** Conversions between apps MUST report their losses and need the user's acceptance
  before they replace anything.

### 7.8 Return-URL callbacks (`#r1.`)

The callback form mirrors `#v1.`, so that one versioned grammar covers both state and results.

The full protocol, with its limits and test vectors, is [spec/r1-callbacks.md](spec/r1-callbacks.md).

- **Request.** A opens B's URL with two query parameters, `return=<the exact return URL>` and
  `state=<a fresh unguessable nonce>`, and optionally `verb=`. Any state that A needs to restore stays in A (in its
  URL or a prefixed local store). It never goes out with the request.
- **Response.** B navigates to the return URL with the fragment
  `#r1.<base64url JSON>`, where the JSON is `{from, verb, state, result}`:
  - `from` is B's origin;
  - `verb` names the operation, such as `publish` or `pick`;
  - `state` is the nonce, echoed back;
  - `result` is data only.

  `result` holds exactly one of `{ok:<data>}`, `{cancelled:true}` or
  `{error:{code,message}}`, so cancellations and errors return too.
- **7.8.1** B MUST return only to a URL whose origin is on B's allowlist, or one the user
  approved in that same flow. A MUST reject a response whose `state` does not match a pending
  request, or whose `from` is not the origin it called. Payloads are size-bounded before
  decoding.
- **7.8.2** `#r1.` carries no credentials and no executable content, and A applies `result`
  only through its usual validation and user actions.
- **7.8.3** `#hashbin_publish=` remains supported as a legacy callback reader.

### 7.9 Capability manifests

The full format, with its limits and test vectors, is [spec/256t-app.md](spec/256t-app.md).

- **7.9.1** Each app SHOULD serve a data-only manifest at `<base URL>.well-known/256t-app.json`.
  For an app at an origin root, that is `/.well-known/256t-app.json`. For a GitHub Pages project
  site, it is under the project path, because the origin's own `/.well-known/` belongs to the
  user site. It
  describes the app's origin and paths, the document types and versions it accepts, the
  representations it exports, its size limits and its supported operations (`inspect`,
  `import`, `embed`, `run`, `export`). The model is DBA's `/.well-known/dba-site.json`.
- **7.9.2** A data-only **registry** (initially kept in Fragment Kit) lists known apps and
  copies their manifests, so that "Open with" choosers work offline. A fork can replace the
  registry through configuration (3.2.1).
- **7.9.3** A fetched manifest MUST match its registry entry or the user's explicit choice
  before it is trusted. Manifests never cause code to be downloaded or run.

---

## 8. Shared services

**Why:** static apps need a few things they cannot provide themselves. A small number of
simple, generic services lets many apps share them, so that most growth happens in apps.

### 8.1 Current services

| Service | Provides |
| --- | --- |
| **devicebasedauth.org (DBA)** | Device-bound, revocable, human-readable credentials and grants, plus the frame through which apps reach every other service |
| **cronly** | Named HTTP/JS actions, variables, encrypted secrets, and cron/manual/webhook triggers |
| **HashBin** | Publishing, retaining and serving 256t content, plus Publish approval flows |
| **SubEtha** | Messaging between any devices over any transport |
| **P2PMFA / notjustme.us** | Person-to-person verification and signed links, and secrets held behind multi-person procedures |

tally (the ledger) and 256t (the addressing spec) are infrastructure that these services build
on ([§1](#1-the-ecosystem-at-a-glance)).

### 8.2 When something becomes a service

A capability becomes a new shared service only if **all** of these hold:

- **8.2.1** A static page fundamentally cannot do it: it needs secrets, money, durable storage,
  time, push delivery or trusted third-party verification.
- **8.2.2** It is generic: its API knows nothing about any particular app's document types.
- **8.2.3** It uses the existing foundations: DBA for identity and authorization, and tally for
  money. It does not invent its own.

Otherwise, build it in an app, or in Fragment Kit if several apps need it.

### 8.3 Requirements for every service

- **8.3.1** The service meets [§3.3](#33-infrastructure) (spec, vectors, adapters,
  self-hosting) and [§4](#4-tiny-positive-margin) (pricing).
- **8.3.2** **Immutable versions.** A versioned path, SDK or frame (`/v1/`, `/frame/v1.2/`,
  `/sdk/v1.6.0/`) MUST NOT change behavior in place. SDKs MUST be SRI-pinnable. Old versions
  keep working through a published deprecation window. Clients MUST NOT fall back silently
  between versions or routes. Released tags are never moved.
- **8.3.3** Credentials MUST NOT be held on an app's origin. Apps reach services through the
  DBA frame or the service's own approval origin, and storage and cache names are prefixed.
- **8.3.4** Errors MUST be typed and visible, and every request a user makes must succeed or
  say why not.

---

## 9. Identity and authorization

**Why:** one revocable identity layer that shows exactly what each device may do beats a
separate login per service.

- **9.1** **DBA is the canonical identity and authorization layer.** Services MUST accept DBA
  credentials, and apps reach services through DBA grants that name the exact sites, actions,
  namespaces and budgets.
- **9.2** Google, GitHub and similar sign-ins (directly or through Clerk) MAY be offered as
  optional ways to sign in, link or recover an account. They MUST NOT be required.
- **9.3** Grants MUST be least-privilege, human-readable and revocable by their owner at any
  time. Consent MUST show the exact origins, actions, data destinations and budgets before the
  user approves.
- **9.4** An app MUST NOT automate linking accounts or granting consent. Both start from a user
  action and happen on the issuing service's origin.

---

## 10. Disclosure and revocation

**Why:** people should be able to build useful things with their own information, such as a
"find my friends" app just for their family. That is achieved by **disclosure and revocation
rather than restriction**.

- **10.1** Every app and service MUST disclose, before the information is used, what
  information it uses, where it goes and who can see it.
- **10.2** Every grant of access to information MUST be revocable by the person it concerns,
  and the revocation MUST take effect promptly and visibly.
- **10.3** Within that, apps MAY use any information the user chooses to share (location,
  contacts, activity). Do not add restrictions that would stop a user from building tools for
  their own circle.
- **10.4** Services SHOULD document what they record and for how long.
- **10.5** Disclosure does not relax **secret handling**. Credentials and keys stay off app
  origins and out of URLs, documents, drafts, reports and logs ([§5.7](#5-url-as-mobile-state),
  [§8.3.3](#83-requirements-for-every-service)).
- **Problem reports.** Every app and service MUST offer a way to report a problem to its owner, to everyone,
  signed in or not. An app whose owner has set no place for reports MUST show no such offer, and a fork MUST NOT
  send reports to the owner of the app it was forked from.
- A report MUST be sent only when the person agrees, by pressing "Report a problem" or accepting an offer made after
  an error, and after they could read exactly what would be sent. Nothing MAY be sent, and no request made for it, before that.
- Credentials, keys and message contents MUST be removed, always. The document, and anything else the person wrote, is left
  out unless the person adds it. Each app MUST say what else its reports leave out, and test that with planted values.
- A report MUST be encrypted on the sender's device to a key only the owner, and people or agents the owner gave a
  read-only key, can use. The app MUST say who that is and how long reports are kept.
- Reporting MUST be free for the sender up to a stated limit (5 an hour and 20 a day from one device today).

---

## 11. AI

These rules apply to **every** app and service that uses models (Fragment Kit's
[docs/ai.md](docs/ai.md) is the reference implementation).

- **11.1** AI is opt-in through a separate entry point. Loading a link never calls a model,
  downloads weights or spends money.
- **11.2** Keys never sit in app-origin storage, URLs, documents, drafts, reports or logs.
- **11.3** Before every paid call, reserve the estimated cost and set `maxTokens`.
- **11.4** Model output is bounded, strictly normalized and rendered as text. It is applied or
  run only by an explicit user action.
- **11.5** Weight hashes are verified on write and read, and only pinned engines are loaded.
- **11.6** Hosts are reached through exact origin allowlists with per-app consent and budgets,
  and no silent connection fallback.

---

## 12. Fragment Kit and Binfire

### 12.1 Fragment Kit

- **12.1.1** Fragment Kit is the **one recommended way** for apps to implement URL state, 256t
  content, sharing and QR, and access to the shared services. Apps SHOULD use it instead of
  keeping their own copies.
- **12.1.2** It is buildless native ES modules, pinned by exact release in each app, and it
  never requires a production bundler or a runtime server.
- **12.1.3** Optional capabilities (services, AI) live behind separate entry points, so that an
  app pays for, and is exposed to, only what it imports.
- **12.1.4** Document adapters, execution engines and sandbox isolation belong to the apps.

### 12.2 Binfire

- **12.2.1** **Progressive enhancement only.** Every app MUST work fully in ordinary browsers.
  Binfire may only make things easier (native QR scanning, verified offline packages,
  Bluetooth, sound or multi-frame QR transfer, a native Save). No feature may exist only in
  Binfire.
- **12.2.2** Binfire follows the same rules as apps: link loading as in §5.4, verified content,
  visible failures, and configuration (not hard-coded domains) for registries and links.

---

## 13. Conformance and deviations

- **13.1** Every ecosystem repository's `AGENTS.md` MUST link to this document and contain a
  **Deviations** list. Each entry gives the rule number, what differs, why, and the plan (or
  "permanent" with a justification).
- **13.2** Agents MUST NOT introduce a deviation that is not declared. If a task requires one,
  ask the owner, and record it if it is approved.
- **13.3** Status and release claims MUST describe actual remote state. A prepared artifact is
  not a published release or a deployment.
- **13.4** Changes to this document are made in this repository, in small commits, with a line
  in the [decision record](#15-decision-record).

### 13.5 Fleet status (audit of 2026-12-09)

Every ecosystem repository now has an MIT `LICENSE` and a "Deviations" section in its `AGENTS.md`,
from an evidence-based audit of its default branch. Those lists are the detail. The patterns below
recur across repositories and are best decided once.

- **Link loading (§5.4). Decided:** opening a link runs its code in the app's sandbox, as Fragment
  Kit's `run` default already does, and §5.4 now says so. The apps' sandboxes have not yet been
  audited against the rest of §5.4.
- **Sign-up requires a social login (§9.2).** HashBin and cronly accounts can be created only
  through Clerk, and a DBA device session cannot reach account routes. DBA's own deployment
  requires a Clerk app. **Decided:** HashBin and cronly will be changed to work with DBA alone,
  without Clerk.
- **Money outside tally (§4.1.1, §8.2.3).** notjustme keeps its own balances and Stripe checkout.
  **Decided:** it is scheduled to migrate to tally. SubEtha has already moved in code (subetha
  9901e97), and its production cutover waits on owner steps listed in tally's STATUS.md.
- **Margin band (§4.2). Decided:** existing prices change wherever needed to fit the one global
  model (§4.2.3a). Repricing is still to do:
  - SubEtha's generator omits `k`, so 12 SKU-tier pairs are under the floor on kept revenue.
  - Most SKUs in SubEtha, notjustme, DBA, HashBin and cronly are above the 50% ceiling, none with a
    listed reason. HashBin prices in whole cents, which forces some SKUs to about 99%.
  - HashBin's cold single-request leases lose money.
  - No service generates the ceiling warning.
- **Fixed costs, reserves, books, reviews and reconciliation (§4.2.2a, §4.3, §4.1.7).** No
  service recovers fixed costs from a top-up fee. HashBin alone has a reserve model, and that model
  counts user balances (§4.3.3). There are no published books or review logs, and no service
  reconciles its meters against the Cloudflare invoice.
- **Loss budgets and caps (§4.3.1).** Only HashBin states a loss budget. No service has
  provider-side billing alerts configured.
- **Portability (§3.1.1, §3.3).** No service offers a complete self-serve export; cronly comes
  closest. Self-hosting guides are missing, and Clerk and Stripe are mostly not behind adapters.
- **Host configuration (§3.2.1, §6.4).** Apps hard-code AI and content hosts in their CSPs.
  Fragment Kit's `main` (not yet released) configures HashBin's service and content bases
  (`hashbin: {serviceBase, contentBase}`), each shared service's origin and the DBA frame, so an
  app can use a self-hosted instance paired with its own DBA frame. devicebasedauth.org's frames
  still list only the default sites.
- **`#r1.` callbacks (§7.8)** are implemented on Fragment Kit's `main` (unreleased); no app or
  service sends or answers them yet.
- **`256t-app.json` manifests (§7.9)** are read and checked by Fragment Kit's `main` (unreleased),
  with an empty default registry; no app serves a manifest yet.

---

## 14. Open questions

The decisions are made (see the decision record). What remains is specification work:

- Implementing `#r1.` and `256t-app.json` (now specified in [spec/](spec/README.md), with
  vectors) in a Fragment Kit release, with its API in [docs/contracts.md](docs/contracts.md).
  After that comes the first registry, built from manifests that the apps actually declare.
- Review the [draft cross-service export bundle format](spec/export-bundle.md) and its access
  rules (3.1.1a), then test adoption with a service.
- How `k` (the share of revenue kept) is measured and updated, and who records the quarterly
  price review.
- Which resources each service bills from usage reports rather than per-action meters, and how
  often meters are reconciled against invoices.

---

## 15. Decision record

| Date | Decision |
| --- | --- |
| 2026-12-09 | Document created from an owner interview. Audience: agents and maintainers. Normative (RFC 2119). Lives at the root of Fragment Kit as `PRINCIPLES.md`, and repositories declare deviations in their `AGENTS.md`. |
| 2026-12-09 | Name: "256t ecosystem". Shared services: DBA, cronly, HashBin, SubEtha, P2PMFA/notjustme. tally and 256t are infrastructure. |
| 2026-12-09 | No lock-in includes infrastructure: specs with vectors, vendor adapters, self-hosting and data export are all required. |
| 2026-12-09 | Margin band: 15% floor, 50% ceiling per SKU. Meter whatever costs money, unless metering costs substantially more than a covering fixed charge. Prices are platform-specific. Hard caps, a reserve target, fail-closed and published books. |
| 2026-12-09 | DBA is canonical identity, and social sign-in is optional linking. MIT license everywhere. Immutable service versions. |
| 2026-12-09 | Deep linking: open-with by URL is primary, and callbacks, embeds and capability manifests are also supported. Big state: offer a CID and never upload silently. |
| 2026-12-09 | Margin is measured on revenue kept after refunds and disputes (`k`). Ecosystem floor 15% and ceiling 50%. Services with a higher floor conform and lower prices as reserves fill. Fixed costs are recovered by the top-up fee. |
| 2026-12-09 | Reserve target per service follows HashBin's formula, with user balances excluded. Quarterly price review against the published books. Cost-uncappable services do not launch. |
| 2026-12-09 | Provider usage data: bill from usage reports inside prepaid holds for cheap resources, and reconcile meters against invoices. Self-hosted paying instances use the same generator and checks on their own costs. |
| 2026-12-09 | Callbacks use `return=` and `state=`, answered with `#r1.<base64url JSON>`. Capability manifests live at `/.well-known/256t-app.json`, with a forkable registry. Export is per service, plus an optional CID bundle. The public-repo rule covers ecosystem repositories only. |
| 2026-12-09 | Opening a link MAY run its code inside the app's sandbox unless the link has `run=0`, and does nothing else (§5.4 amended, matching Fragment Kit's `run` default). |
| 2026-12-09 | HashBin and cronly will be changed to work with DBA alone, without Clerk. SubEtha and notjustme balances are scheduled to migrate to tally (SubEtha's code had already moved). |
| 2026-12-09 | Existing prices change wherever needed to keep one simple, consistent global pricing model, with no legacy exceptions (§4.2.3a). |
| 2026-12-09 | Privacy by disclosure and revocation rather than restriction. AI rules apply ecosystem-wide. Binfire is progressive enhancement only. Domains are configuration, and app repositories are forkable. |
| 2026-12-13 | Fleet status (§13.5) updated after Fragment Kit's own audit: HashBin and 256t bases are configurable on its `main`; other service origins are not. Its deviations are in its `AGENTS.md`. |
| 2026-12-13 | Fleet status (§13.5): Fragment Kit's `main` also configures each shared service's origin and accepts another DBA instance's frame (owner's choice: instance configuration). |
| 2026-12-13 | Fleet status (§7.8, §13.5): Fragment Kit's `main` implements `#r1.` callbacks for both sides, unreleased. |
| 2026-12-13 | Fleet status (§7.9, §13.5): Fragment Kit's `main` reads `256t-app.json` manifests and configurable registries, unreleased. |
| 2026-12-22 | Every app and service offers problem reports through SubEtha: only with the person's agreement, after seeing what is sent, encrypted to the owner, signed in or not, 5 an hour and 20 a day unpaid from one device (§10). |
