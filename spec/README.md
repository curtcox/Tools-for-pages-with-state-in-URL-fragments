# Ecosystem specs

Cross-app protocols of the 256t ecosystem ([PRINCIPLES.md](../PRINCIPLES.md)). They live outside
`docs/` because that directory ships with each Fragment Kit release, and these specs are not
part of any release yet. When Fragment Kit implements one, [docs/contracts.md](../docs/contracts.md)
describes its API and links back here.

| Spec | Status | Vectors |
| --- | --- | --- |
| [Cross-service export bundle](export-bundle.md) | Draft for review | [export-bundle.json](vectors/export-bundle.json) |
| [Return-URL callbacks (`#r1.`)](r1-callbacks.md) | Implemented in Fragment Kit `main` (unreleased): `src/core/callbacks.js` | [r1.json](vectors/r1.json) |
| [App capability manifests and registries (`256t-app.json`)](256t-app.md) | Implemented in Fragment Kit `main` (unreleased): `src/core/apps.js` | [256t-app.json](vectors/256t-app.json) |

The export bundle has a [data-only reference parser](reference/export-bundle.mjs) and
[conformance tests](../tests/spec-export-bundle.test.js).

[`reference/deep-links.mjs`](reference/deep-links.mjs) is a data-only reference validator.
`npm test` checks it against every vector (`tests/spec-deep-links.test.js`).
[`reference/generate-vectors.mjs`](reference/generate-vectors.mjs) regenerates the vectors.
Vectors are a contract, so review every diff it produces. An independent implementation passes
when it accepts every `valid` vector with the same result and rejects every `invalid` one.
Matching the error `code` is recommended but not required.
