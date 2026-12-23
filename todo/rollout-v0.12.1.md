# Release — v0.12.1 (2026-12-23, America/Chicago)

[v0.12.1](https://github.com/curtcox/Tools-for-pages-with-state-in-URL-fragments/releases/tag/v0.12.1)
fixes problem reports: when an app's document can't be read, an error's message is left out instead of
kept with whatever it quotes. The feedback panel loads the QR code only when it is used.
[Release run 51423490297](https://github.com/curtcox/Tools-for-pages-with-state-in-URL-fragments/actions/runs/51423490297)
passed unit, Chromium, Firefox and WebKit, then published-demo verification.

Every client on v0.12.0 needs this version **before its owner sets a topic**.

## Client rollout

On 2026-12-23 every client below pinned v0.12.1 on `main`, with vendored bytes equal to the tag's and CI green.
All are deployed except AudioOnline, whose deploy is its owner's manual step. None has a topic yet.

| Client | Commit | Client | Commit |
|---|---|---|---|
| Todo | `8826f81` | Pages | `c605aef` |
| GnuPlotOnline | `8f1fd86` | Calendar | `d140b47` |
| AudioOnline | `9a2c41a` | Notebooks | `5c4039d` |
| PythonOnline | `d368773` | Sheets | `73ab28f` |
| ManimOnline | `2949d79` | Apptron | `3794b6a` |
| GPTScript | `d8689b4` | Gripeline | `2c04c1d` |
| Livelier | `10986a2` | Pedway | `9f27987` |
| MODL | `e51d522` | Slidev | `3fc3ef3c` |
| R | `22bb452` | | |
