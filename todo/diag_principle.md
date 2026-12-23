# Proposed text for PRINCIPLES.md: problem reports

For the owner to approve, change or refuse (`^diag-principle-approve`). It writes down the owner's decisions of
2026-12-22. Nothing here is in force until it is in [PRINCIPLES.md](../PRINCIPLES.md).

To add to §10, after 10.6 or whatever is last there:

> - **Problem reports.** Every app and service MUST offer a way to report a problem to its owner, to everyone,
>   signed in or not. An app whose owner has set no place for reports MUST show no such offer, and a fork MUST NOT
>   send reports to the owner of the app it was forked from.
> - A report MUST be sent only when the person agrees, by pressing "Report a problem" or accepting an offer made after
>   an error, and after they could read exactly what would be sent. Nothing MAY be sent, and no request made for it, before that.
> - Credentials, keys and message contents MUST be removed, always. The document, and anything else the person wrote, is left
>   out unless the person adds it. Each app MUST say what else its reports leave out, and test that with planted values.
> - A report MUST be encrypted on the sender's device to a key only the owner, and people or agents the owner gave a
>   read-only key, can use. The app MUST say who that is and how long reports are kept.
> - Reporting MUST be free for the sender up to a stated limit (5 an hour and 20 a day from one device today).

And one row in the decision log:

> | 2026-12-22 | Every app and service offers problem reports through SubEtha: only with the person's agreement, after seeing what is sent, encrypted to the owner, signed in or not, 5 an hour and 20 a day unpaid from one device (§10). |
