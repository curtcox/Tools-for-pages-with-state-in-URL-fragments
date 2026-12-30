# 256t export bundle, version 1 draft

Draft for review under [PRINCIPLES.md §3.1.1a](../PRINCIPLES.md#31-users).
A bundle lists standalone service exports so a user can save one CID for the collection.
A service still produces its own documented export. This format adds no service operation,
account linking, import, or restore semantics.

## Manifest

The manifest is a UTF-8 JSON object of at most 65,536 bytes. It has exactly three fields:

| Field | Value |
| --- | --- |
| `format` | The string `256t-export-bundle`. |
| `version` | The number `1`. |
| `exports` | An array of 1 to 256 export references. |

Each reference has exactly these fields:

| Field | Value |
| --- | --- |
| `service` | A lowercase service identifier matching `[a-z][a-z0-9-]{0,31}`, such as `subetha`. It is a format hint, independent of the deployment's origin. |
| `mediaType` | The media type of the standalone export, with lowercase type and subtype and no parameters. Each part starts with a letter or digit and has at most 64 characters from `a-z0-9!#$&^_.+-`. |
| `cid` | A nonempty object's canonical [256t CID](https://github.com/curtcox/t256), as a bare case-sensitive string. The CID identifies the exact stored bytes and declares their length. |
| `access` | `public` for standalone export bytes intentionally made public or `sealed` for ciphertext opened by the recipient to obtain the standalone bytes. |

The same service may appear more than once, as with two organizations. The pair
`(service, cid)` is unique. Array order is presentation order. A producer uses unique
JSON field names. If a reader accepts duplicate field names, the last value has the same
meaning as in ECMAScript JSON parsing. A reader rejects unsupported versions, unexpected
fields and invalid references before offering to open any entry.

No canonical JSON serialization is required. The manifest CID identifies the exact bytes
as written, or the exact ciphertext bytes if the manifest is sealed. References are leaves
for bundle processing. A reader does not follow a child as another bundle, execute it, or
resolve URLs and attachments inside a service export. Service-specific handling remains a
separate action. Missing or expired content can be reported per entry.

## Access and retrieval

- A bundle grants no access on its own. Use the service's existing export permission to obtain
  each file. A service identifier or verified CID does not authenticate the exporter or
  establish permission to release the data.
- Treat HashBin content and its CIDs as public. Account and organization exports are usually
  private even after tokens are removed. Seal private exports on the user's device before
  upload. Also seal the manifest if it describes private exports or would reveal private
  information about the collection. A manifest published in plaintext has only public entries,
  and publishing those entries requires the user's explicit approval.
- For sealed content the CID is over ciphertext, not the original bytes. Keys, recovery
  material, capabilities, bearer URLs and ACLs stay outside the manifest. An export or
  manifest may use an existing authenticated encryption envelope agreed by the sender and
  recipient. This draft neither defines that envelope nor chooses how to share keys. The
  recipient needs that context as well as the CID. A reader must authenticate sealed content
  before handing plaintext to a service-specific handler. A shape check alone cannot tell if
  bytes labeled `sealed` are encrypted.
- Parsing the manifest is local and has no side effects. Use only a user-configured content
  resolver. Obtain consent before resolving the bundle or children, including the destination
  and any cost. Bound the downloaded bytes and check the root CID before opening or parsing
  the manifest. For children, enforce per-item and aggregate size limits and timeouts chosen
  by the resolver. Check the length from the CID before retrieval and verify the exact stored
  bytes against it before decryption, decoding or handing them to a service. Stop on failure
  without changing the downloaded file or following a replacement location.
- A CID guarantees byte identity when verified. It does not buy retention or guarantee future
  availability. Keep the standalone exports and any recovery material in a user-controlled
  backup.

The [vectors](vectors/export-bundle.json) include a manifest referencing two synthetic files
shaped like SubEtha and todospace exports. The files are deliberately small and synthetic.
They exercise composition and byte verification, not either service export schema or an
encryption envelope.
