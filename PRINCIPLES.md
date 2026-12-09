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
- **2.4** Repositories SHOULD be public by default. A private repository is a declared
  deviation.

---

## 3. No lock-in

**Why:** leaving, and mixing with other ecosystems, should be easy for users, developers and
operators alike. That covers infrastructure as well as data.

### 3.1 Users

- **3.1.1** A user MUST be able to export everything a service holds for them (content,
  balances and statements, jobs, topics, subscriptions, issued credentials and grants) in a
  documented, machine-readable format, without the operator's involvement.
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
  prices from its own cost model rather than copy someone else's. Provider billing (for
  example Cloudflare's usage billing) MAY supplement or replace in-house metering where that
  is cheaper and still meets 4.1.3 and 4.2.

### 4.2 The margin band

Per-SKU margin is `(price − worst-case marginal cost) / price`. It is measured before the
top-up fee (which covers card processing and fixed costs) and at every volume tier.

- **4.2.1** Floor: every SKU MUST have a margin of **at least 15%**.
- **4.2.2** Ceiling: no SKU SHOULD have a margin **above 50%**. Every SKU above the ceiling
  MUST be listed with its reason (for example "abuse deterrent" or "cost bound not yet
  measured") and a plan to bring it down.
- **4.2.3** Prices MUST be generated from a checked-in cost model, and CI MUST fail when the
  floor is broken (SubEtha's `pricing/` is the model to follow). CI SHOULD warn above the
  ceiling.
- **4.2.4** Prices, cost models and the margin of each SKU MUST be public, and the live price
  list MUST be machine-readable (for example `GET /v1/prices`).

### 4.3 Surviving surprises

- **4.3.1** **Hard spending caps.** Every service MUST have provider-side caps or alerts so that
  a bug, abuse or a provider price change cannot push losses past the service's stated
  **loss budget** (HashBin's is about $500 a year). A service whose costs cannot be capped
  MUST NOT launch.
- **4.3.2** **Fail closed on cost.** If a cost cannot be bounded, or a price is missing or
  stale, the operation MUST be refused (402 or 503) rather than risk a loss.
- **4.3.3** **Reserve target.** Each service MUST document a cash reserve target. Margin builds
  toward it, and once the reserve reaches its target, prices SHOULD come down toward the floor.
- **4.3.4** **Publish the books.** Each service SHOULD publish its aggregate costs, revenue and
  reserve regularly, so anyone can check that the margin really is tiny.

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
- **5.4** **Loading a link MUST be inert.** It never runs code without an explicit user action,
  calls a model, spends money, uploads, schedules, sends or subscribes.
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
| **Return-URL callbacks** | A opens B with a return URL. B delivers the result into A's fragment (as `#hashbin_publish=…` does). | One instance; grammar to be standardized |
| **Embed protocol** | A embeds B's dedicated `/embed` view, using a versioned MessagePort protocol | Proposed ([CLIENT-REUSE.md §5](CLIENT-REUSE.md)) |
| **Capability manifests** | Each app publishes a data-only manifest of what it accepts and produces, which drives "Open with" choosers | Proposed ([CLIENT-REUSE.md §1](CLIENT-REUSE.md)) |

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
- **12.2.2** Binfire follows the same rules as apps: inert link loading, verified content,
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

### 13.5 Known gaps (observed 2026-12-09)

These are recorded so that each repository can add them to its deviations list or fix them.

- **License files (§2.1):** cronly, device-based-auth, subetha, tally, binfire, 256t.org and
  not-just-me had no `LICENSE` file.
- **Margin ceiling (§4.2.2):** some cronly SKUs, measured against the worst-case bounds in its
  own pricing doc, are above 50% (for example "Change" at 100 µ$ against 20 µ$, and DBA link
  start at 100 µ$ against 35 µ$).
- **Callback grammar (§7.3):** only HashBin Publish has a callback, and there is no shared
  grammar yet.
- **Data export (§3.1.1), self-hosting guides (§3.3.3) and published books (§4.3.4):** these
  have not yet been audited across the services.

---

## 14. Open questions

- The return-URL callback grammar, and the schema and discovery of capability manifests.
- The reserve target for each service, and how the ceiling is reviewed against the actual
  reserve.
- Where provider billing (such as Cloudflare's) can stand in for metering while still meeting
  reserve-before-act.
- How platform-specific price lists are published and labeled for self-hosted instances.
- How the export formats of the different services relate, for example a single "take
  everything" bundle addressed by CID.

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
| 2026-12-09 | Privacy by disclosure and revocation rather than restriction. AI rules apply ecosystem-wide. Binfire is progressive enhancement only. Domains are configuration, and app repositories are forkable. |
