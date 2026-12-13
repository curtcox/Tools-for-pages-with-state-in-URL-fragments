# App capability manifests (`256t-app.json`) and registries, version 1

Status: **implemented on Fragment Kit's `main`** (`src/core/apps.js`, see
[docs/contracts.md](../docs/contracts.md#app-capability-manifests-256t-appjson)), not yet in a release.
No app serves a manifest yet, and the kit's registry is empty. `createOpenWithDialog` is the
kit's chooser (T4). Rule source: [PRINCIPLES.md §7.9](../PRINCIPLES.md#79-capability-manifests).
Vectors: [vectors/256t-app.json](vectors/256t-app.json). Reference validator:
[reference/deep-links.mjs](reference/deep-links.mjs).

A capability manifest says what an app can open, take in, produce and do, so that other apps
can offer "Open with…" and "Insert from…" without guessing. It is **data only**: it never
causes code to be downloaded or run, and it carries no credentials, scripts or engine URLs.

## 1. Location

An app's **base URL** is `origin + path`, for example `https://curtcox.github.io/PythonOnline/`.
Its manifest is served at:

```
<base URL>.well-known/256t-app.json
```

For an app at an origin root this is the standard RFC 8615 location
(`https://app.example/.well-known/256t-app.json`). For a GitHub Pages **project** site, the
origin's own `/.well-known/` belongs to the user site, so the manifest sits under the project
path instead (`https://curtcox.github.io/PythonOnline/.well-known/256t-app.json`).

GitHub Pages builds with Jekyll by default, and Jekyll drops dot-directories. An app that serves
its manifest from Pages MUST either have a `.nojekyll` file or list `.well-known` under `include`
in `_config.yml`.

Serve the manifest as `application/json`, no larger than 64 KiB. It SHOULD be reachable with
CORS (`Access-Control-Allow-Origin: *`), because it is public data.

## 2. Format

A JSON object with **exactly** these fields (any unknown field is an error, as in
PRINCIPLES.md §7.2):

| Field | Required | Value |
| --- | --- | --- |
| `format` | yes | `"256t-app"` |
| `version` | yes | `1` |
| `name` | yes | Plain text, 1–100 characters |
| `description` | no | Plain text, 1–1,000 characters |
| `origin` | yes | The exact origin: `https:` (or `http:` on loopback), no path |
| `path` | yes | The base path: it starts and ends with `/`, has no `.` or `..` segments, and is at most 256 characters |
| `opens` | yes | The fragment forms the app opens: a subset of `v1` (`#v1.`), `cid` (`#<CID>`) and `legacy` (the app's own older forms) |
| `operations` | yes | A subset of `inspect`, `import`, `embed`, `run` and `export` (as in [CLIENT-REUSE.md](../CLIENT-REUSE.md#1-declare-producer-and-consumer-capabilities)). It may be empty. |
| `documents` | no | Up to 32 of `{type, versions, maxBytes}`. `type` is the document envelope's `type` (`^[a-z0-9][a-z0-9-]{0,63}$`), `versions` is a non-empty list of positive integers, and `maxBytes` runs from 1 byte to 1 GiB. |
| `accepts` | no | Up to 32 of `{media, maxBytes?, name?}`: inputs the app can import |
| `exports` | no | Up to 32 of `{media, maxBytes?, name?}`: outputs the app can produce. `name` names an output (`stdout`, `figure`). |
| `callbacks` | no | Up to 32 of `{verb, input?, returns}`: the [`#r1.`](r1-callbacks.md) verbs the app answers, with the media types it takes and returns. Verbs are unique. |
| `embed` | no | `{path, protocol: 1}`: a dedicated embed view inside `path`. It is present exactly when `operations` contains `embed`. |
| `links` | no | Any of `docs`, `gallery`, `source` and `issues`, each an absolute HTTPS URL with no fragment |

Media types are lowercase `type/subtype` (`text/x-python`, `image/png`). Every list rejects
duplicates. JSON nesting is at most 16 levels.

A manifest describes what the app does now. It promises nothing it does not implement, and
the app still validates everything it is given (PRINCIPLES.md §7.2).

### Example

```json
{
  "format": "256t-app",
  "version": 1,
  "name": "PythonOnline",
  "description": "Run Python in the browser.",
  "origin": "https://curtcox.github.io",
  "path": "/PythonOnline/",
  "opens": ["v1", "cid", "legacy"],
  "operations": ["inspect", "import", "run", "export"],
  "documents": [{"type": "python", "versions": [1], "maxBytes": 5242880}],
  "accepts": [{"media": "text/x-python", "maxBytes": 1048576}],
  "exports": [{"media": "text/plain", "name": "stdout"}, {"media": "image/png", "name": "figure"}],
  "callbacks": [{"verb": "run", "input": ["text/x-python"], "returns": ["text/plain"]}],
  "links": {"docs": "https://curtcox.github.io/PythonOnline/docs/", "source": "https://github.com/curtcox/PythonOnline"}
}
```

These values are illustrative. PythonOnline does not serve this manifest, and its real
capabilities have not been declared.

## 3. Registries

A registry is a data-only list of manifests, so that choosers work offline and without
fetching anything:

```json
{"format": "256t-registry", "version": 1, "name": "…", "apps": [<manifest>, …]}
```

- `apps` holds at most 500 complete, valid manifests, with no two sharing an `origin` + `path`.
  `name` is optional plain text of 1–100 characters. A registry is at most 1 MiB.
- The ecosystem's registry will initially be kept in Fragment Kit. It is **configuration**: a
  fork or a self-hosted deployment supplies its own (PRINCIPLES.md §3.2.1).
- A registry MAY itself be published as 256t content and pinned by CID.

## 4. Trust and refresh

- **T1** A client takes a manifest from its configured registry, or fetches one from a base URL
  the user chose explicitly. It never fetches a base URL taken from a document or a link.
- **T2** A fetched manifest MUST describe the place it was fetched from:
  `origin + path + ".well-known/256t-app.json"` must equal the fetch URL (`location` otherwise).
  Fetching follows no redirects to another origin and enforces the 64 KiB limit before parsing.
- **T3** If a fetched manifest differs from the registry's copy, the client keeps using the
  registry's copy until the user accepts the change or the registry is updated.
- **T4** Choosers say which app will open the content, what will be sent to it and what will
  be lost (CLIENT-REUSE.md §3) before acting. Opening the app is open-with by URL (§7 of the
  principles). Nothing runs until the user acts in the receiving app.
