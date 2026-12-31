# Fragment Kit

Browser-native modules for static apps with complete document state in URL
fragments. Includes legacy URL readers, bounded codecs, verified HashBin loads
and Publish, QR generation/scanning, local recovery, sharing, offline/PWA,
mobile shell, gallery and consumer tooling. No production bundler or runtime server.

```sh
npm ci
npm test
npx playwright install chromium firefox webkit
npm run demo
npm run check
npm run test:browser
npm run serve
```

### File size limits

`node scripts/file-sizes.mjs` rejects tracked files over a per-type limit
(`--limits` lists them: 100 KiB scripts, 2 MiB wasm, 250 KiB images, and so on).
CI runs it, and `node scripts/file-sizes.mjs --install-hook` makes a pre-push
hook check every blob a push would add, including files deleted in later commits.
Files that were already too big are listed in `scripts/file-sizes.baseline.json`,
a ratchet: a baselined file may shrink but not grow, and once it shrinks or goes
away the check fails until `--update` locks in the gain. `--update` never adds or
raises entries. Exact copies of baselined bytes (such as pinned demo vendor
copies) pass because git stores them once. For a deliberate, reviewed addition
such as a new vendor engine, run `--accept PATH` and commit the baseline with it.
The script stays out of `tools/` and `package.json` because those are hashed into
the release manifest.

Open [Fragment Notes](http://127.0.0.1:8000/demo/) or
[the documentation](http://127.0.0.1:8000/docs/).
The demo imports a checked-in pinned copy exactly like a consumer.

See [the 256t ecosystem principles](PRINCIPLES.md) for the philosophy and shared
mechanisms that apps and services follow.

See [runtime contracts](docs/contracts.md), [migration guide](docs/migration.md),
[tooling](docs/tooling.md), [implementation status](docs/implementation-status.md),
and [the master plan](todo/master_plan.md).

See [client reuse through 256t links](CLIENT-REUSE.md) for the compatibility
matrix and proposed shared mechanisms for cross-repo reuse and embedding.

[v0.7.0 is published](https://github.com/curtcox/Tools-for-pages-with-state-in-URL-fragments/releases/tag/v0.7.0),
with verified release artifacts and the checked-in demo pin. The
[demo and docs are live](https://curtcox.github.io/Tools-for-pages-with-state-in-URL-fragments/).
See [current rollout status](todo/rollout-status.md) for consumer migrations and deployment evidence.

Consumers reference the reusable workflows at immutable `@v2`, created at
`5c12e840cbc2229e1d905830204c78bce6b27cc9` after all three browser gates passed.
This fixes Ubuntu's separate apt mirror-list files. The earlier `v1` remains
unchanged. Runtime code stays pinned to an exact release such as
`vendor/fragment-kit-v0.4.3`; workflow majors do not declare runtime releases.
Future workflow updates require a new immutable reference and an explicit consumer change.

Published `@v4` of **test.yml only** adds optional `working-directory`
(default `.`) for applications inside monorepos. Its nested-package smoke workflow
checks install, pre-test, unit/check/gallery, server, contracts and browser commands.
The owner-approved immutable tag resolves to `3de01b1e3ea6c2508a1831ada35c84e8e242925a`.
The existing `@v3` (`8807ee5`) predates this input and remains unchanged.
Existing consumers and `pages.yml` / `kit-check.yml` remain on immutable `@v2`.
All shell steps, including `pre-test`, server startup and contract/browser
commands, run in the selected directory. `kit-path` and contract config paths
are relative to it. Node's npm cache keys use that directory's `package-lock.json`,
and failure artifacts come from its `test-results/`. A pre-test that builds the
enclosing workspace should first `cd "$GITHUB_WORKSPACE"`.

Runtime v0.4.4 is published at `c410d289dd36040a527d0b64a7c1f23a915765b9`.
Its archive checksums, published manifest and Slidev's prepared pin were verified.
It vendors the deployed SDK v0.6.0
for opt-in opaque DOM execution alongside the unchanged v0.4.0 SDK. Consumers
remain on their exact runtime pins until they explicitly upgrade.

Runtime v0.5.0 is published at `5af77b2e2ec997c64cba2116e41796bf08c1750f`.
Its published manifest was verified independently and every shipped file in the
downloaded archive was hash-checked. It adds a local library of named
documents with explicit-save history, kept in the browser's IndexedDB, plus
file and HashBin export/import of the whole library as a CID-verified catalog.
Consumers remain on their exact runtime pins until they explicitly upgrade.

Runtime v0.7.0 is published at `a93c591b` (release run 47943240076: unit,
Chromium, Firefox and WebKit gates, then published-demo verification). The
downloaded archive matched SHA256SUMS, the published manifest and the demo pin.
It adds the opt-in services entry point (`src/connect/`) and `sw-push.js`.
Tag v0.6.0 (`536d063`) exists but was never published: its release workflow
failed two Firefox services contracts. 0.7.0 contains everything listed for 0.6.0.

**[v0.3.5 is published](https://github.com/curtcox/Tools-for-pages-with-state-in-URL-fragments/releases/tag/v0.3.5)**:
compact controls, readable light/dark buttons, visible dialog dismissal and
individual-pane/split workspace views. Consumer deployments and live acceptance
are recorded in [rollout status](todo/rollout-status.md).

## Not tried on real hardware

The browser tests run Chromium, Firefox and WebKit on a server. Safari itself was not measured. Nor,
for the optional AI, were models running on the device or on a graphics card for R, or other providers for R. If you see a problem there, please open an issue.

## Optional AI

Version 0.4.0 adds optional AI through a separate entry point. See
[AI adoption](docs/ai.md) and [historical implementation snapshot](docs/ai-status.md) and [current adoption evidence](todo/fleet_ai_acceptance.json).
Published [v0.4.3](https://github.com/curtcox/Tools-for-pages-with-state-in-URL-fragments/releases/tag/v0.4.3) is deployed in all eleven client editors. Canonical apps use separate credential hosts; recovery copies use direct, session-only connections. Review, undo, gallery suggestions and model comparisons remain opt-in. [Deployment and verification receipts](todo/rollout-status.md) record actual remote state and remaining coverage limits.
