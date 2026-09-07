# Historical SHA reachability note — Route Blitzer Data Router V1

Date: 2026-09-07

The historical source-of-record commit requested by the clone handoff is:

`81885110ba890102de92ecd34cd3da001c1b24c8`

It exists in the primary VPS's local Git object database. It is not reachable from the
public GitHub refs. Its ancestry includes these local docs commits:

- `59209fc` — campaign router decision, license memo, validation plan, export audit,
  source registry rows, and raw Datazapp input artifacts
- `c17b8c1` — S62 Hennepin source-registry row
- `8188511` — V1 scope decision and related document corrections

The `59209fc` commit contains sensitive raw artifacts, including a parcel/owner master
and an address upload file. Publishing a branch or tag pointing to exact SHA
`81885110ba890102de92ecd34cd3da001c1b24c8` would make that raw-data ancestry reachable
on GitHub. That is prohibited.

Therefore this evidence recovery branch publishes the non-sensitive document content
without publishing the raw-data ancestry. The exact historical SHA remains unavailable
on GitHub by design. Use this note and the full SHA for provenance; use the sanitized
Datazapp evidence branch for aggregate verification metadata only.

Do not attempt to publish the exact historical SHA unless the raw-data commits are first
removed from the public delivery plan through an explicit security review. A rewritten
history would have a different commit SHA and must not be represented as the historical
SHA.
