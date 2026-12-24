# Release — v0.12.2 (2026-12-23, America/Chicago)

[v0.12.2](https://github.com/curtcox/Tools-for-pages-with-state-in-URL-fragments/releases/tag/v0.12.2)
fixes a timing race in the contract test that edits a document and reopens its link: it waits for the address to
change instead of 350 ms. The kit's own tests move to Playwright 1.66.1. The code an app runs is the same as v0.12.1
except for the version number.
[Release run 51498072243](https://github.com/curtcox/Tools-for-pages-with-state-in-URL-fragments/actions/runs/51498072243)
passed unit, Chromium, Firefox and WebKit, then published-demo verification.

No client has been moved to it. A client needs it only if that contract test fails on its runner, as it did in
PythonOnline.
