# Return-URL callbacks (`#r1.`), version 1

Status: **implemented on Fragment Kit's `main`** (`src/core/callbacks.js`, see
[docs/contracts.md](../docs/contracts.md#return-url-callbacks-r1)), not yet in a release or any app. Rule source:
[PRINCIPLES.md §7.8](../PRINCIPLES.md#78-return-url-callbacks-r1). Vectors:
[vectors/r1.json](vectors/r1.json). Reference validator:
[reference/deep-links.mjs](reference/deep-links.mjs), tested by
[`tests/spec-deep-links.test.js`](../tests/spec-deep-links.test.js).

A callback lets app **A** ask app or service **B** to do something (publish, pick, run, sign)
and get the answer back in A's URL. It is built on open-with by URL: the request is B's ordinary
URL with three query parameters added, and the response is A's return URL with a fragment.

## 1. Request

A opens B's URL, with B's own state in B's fragment as usual, and adds these query parameters:

| Parameter | Required | Value |
| --- | --- | --- |
| `return` | yes | The exact URL to come back to. Absolute, `https:` (or `http:` on `localhost`, `127.0.0.1` or `[::1]`), no credentials, **no fragment**, at most 2,048 characters, in normalized form (`new URL(v).href === v`). |
| `state` | yes | A fresh nonce of 22 to 64 characters from `[A-Za-z0-9_-]`, at least 128 random bits. It is used once. |
| `verb` | no | The operation requested: `^[a-z][a-z0-9-]{0,31}$`, such as `publish`, `pick` or `run`. If it is absent, B uses its default operation. |

`return` and `state` each appear exactly once, and `verb` at most once. Any other combination
is a visible error (`request`). If none of the three appear, the URL is not a callback request.

### A's duties

- **R1.1** Before navigating, A records a pending request in prefixed storage, holding
  `state`, B's exact origin, `verb` and an expiry (one hour or less is RECOMMENDED). A keeps
  any state it needs to restore itself (its own `#v1.` or CID) in its return URL or in that
  record. That state never goes out in the request.
- **R1.2** Each request gets a new `state` value.

### B's duties

- **R1.3** B reads the parameters and then removes all three from its URL with
  `history.replaceState` before doing anything else. They must not survive into links B
  builds, drafts or reports.
- **R1.4** B sends a response only to a `return` URL whose origin is on B's allowlist of exact
  origins, or one the user approves in this flow after being shown that origin. Otherwise B
  shows the error and does not navigate.
- **R1.5** Sending the response is a user action in B (or the end of a flow the user started
  there). Loading a link with callback parameters never acts by itself
  ([PRINCIPLES.md §5.4](../PRINCIPLES.md#5-url-as-mobile-state)).

## 2. Response

B navigates to `return` with this fragment:

```
#r1.<base64url of the UTF-8 JSON payload>
```

The base64url is canonical: alphabet `[A-Za-z0-9_-]`, no padding, and re-encoding gives the
same text. The payload is a JSON object with **exactly** these fields:

| Field | Value |
| --- | --- |
| `from` | B's exact origin (`https://hashbin.org`, with no trailing slash) |
| `verb` | The operation performed, in the same grammar as the request |
| `state` | The nonce from the request, echoed back |
| `result` | An object with **exactly one** of the keys below |

| `result` | Meaning |
| --- | --- |
| `{"ok": <any JSON>}` | Success. The value is data only. |
| `{"cancelled": true}` | The user cancelled. |
| `{"error": {"code": "<code>", "message": "<text>"}}` | Failure. `code` matches `^[a-z][a-z0-9_]{0,63}$`, and `message` is plain text of at most 1,000 characters with no control characters other than tab and newline. |

Cancellations and errors return too, so A never waits for an answer that will not come.

### Limits

- The encoded payload is at most 16,384 characters, and the decoded JSON at most 12,288 bytes.
  Both are checked before decoding and parsing. A larger result goes into 256t content, and the
  response carries the CID, for example `{"ok": {"cid": "…"}}`.
- JSON nesting is at most 16 levels.

### Fragment precedence

`#r1.` is a callback form. A reader checks it first, together with `#hashbin_publish=`, before
CIDs, `#v1.` and legacy forms (see the precedence list in
[docs/contracts.md](../docs/contracts.md#url-identity)). `.` never occurs in a CID, so `r1.`
cannot be mistaken for one. A legacy percent-encoded document whose text begins with `r1.`
would now be read as a callback. This is accepted, in the same way as the signed-link note in
the contracts. A P2PMFA `~` signature suffix is not allowed on `#r1.`.

## 3. Acceptance by A

A applies a response only if all of these hold (error codes are from the reference validator):

1. The fragment parses as above (`encoding`, `size`, `payload`, `from`, `verb`, `state`,
   `result` or `depth` otherwise).
2. A pending request with the same `state` exists (`state_mismatch`).
3. `from` equals the origin that request went to (`from_mismatch`).
4. If the request named a verb, `verb` equals it (`verb_mismatch`).
5. The request has not expired (`expired`).

Then A:

- deletes the pending request, so a response is accepted once only;
- removes the fragment with `history.replaceState` and restores its own state;
- validates `result.ok` with its usual document or data validators;
- applies it only through its normal user actions. A result is never run, rendered as HTML or
  turned into code just because it arrived.

A response that fails any check is shown as an error. The current document stays as it is.

## 4. Security notes

- **No credentials, ever,** in a request or a response (PRINCIPLES.md §5.7, §7.3). A grant or
  token belongs on the issuing service's origin.
- `state` stops cross-site request forgery and replay. It is not a secret credential, but it
  must not be logged.
- Query parameters reach B's server logs and may appear in `Referer`. B SHOULD serve
  `Referrer-Policy: no-referrer` or `strict-origin` on pages that accept callback requests.
  A SHOULD put nothing in `return` that it would not want logged.
- `#hashbin_publish=` stays supported as a legacy callback. New callbacks use `#r1.`.

## 5. Example

A (`https://curtcox.github.io/PythonOnline/`) asks HashBin to publish:

```
https://hashbin.org/publish?return=https%3A%2F%2Fcurtcox.github.io%2FPythonOnline%2F&state=n4bd2OspS7vVsEZr8Hc7Qw&verb=publish#v1.…
```

HashBin answers:

```
https://curtcox.github.io/PythonOnline/#r1.eyJmcm9tIjoiaHR0cHM6Ly9oYXNoYmluLm9yZyIsInZlcmIiOiJwdWJsaXNoIiwic3RhdGUiOiJuNGJkMk9zcFM3dlZzRVpyOEhjN1F3IiwicmVzdWx0Ijp7Im9rIjp7ImNpZCI6IkFBQUFBQUFGYUdWc2JHOCJ9fX0
```

which decodes to:

```json
{"from":"https://hashbin.org","verb":"publish","state":"n4bd2OspS7vVsEZr8Hc7Qw","result":{"ok":{"cid":"AAAAAAAFaGVsbG8"}}}
```

The HashBin request URL here is illustrative. HashBin Publish today uses its own SDK flow and
`#hashbin_publish=`.
