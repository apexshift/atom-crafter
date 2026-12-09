# engine/document/

The save state machine for one open document. The status is `clean`, `editing`, `writing`, `conflict`, or `failed`. This directory does not touch the disk. The caller passes a writer that reads a digest and writes bytes, and a schedule that runs a callback later.

`defer` in `openDocument` asks that schedule to run after 150 ms. It does not call `setTimeout`. An `Intent` or a `DiskChanged` while the status is `writing` or `failed` leaves the document unchanged. `save` writes only from `editing`, and only when `readDigest` still matches `base`.

## Files

- `machine.ts` exports `clean`, `startWrite`, and `step`. `step` handles `Intent`, `DiskChanged`, `WriteOk`, `WriteFailed`, and `Resolve`. `Resolve` on a conflict returns to `editing` with `base` set to the disk digest. `Resolve` on a failure returns to `writing` with the same bytes.
- `documentHost.ts` exports `openDocument`. `intent` records an edit. `save` writes when the status and the digest allow it. `defer` cancels the previous pending callback.
- `DocumentWriter.tla` is the TLA+ model of those statuses. The `Bug` constant can enable `writeDespiteDisk`, `dropIntent`, `applyTwice`, or `staleRewrite`.
- `DocumentWriter.cfg` checks `Spec` with `Bug` set to `none`, and the invariants `NoLostUpdate`, `EveryIntentOneOutcome`, and `NoStaleRewrite`.
- `documentWriter.view.mjs` labels those statuses for a statechart view. `machine.ts` does not import it.

## How it relates to neighbors

[../../electron-main/parse/pages.ts](../../electron-main/parse/pages.ts) opens a host for page writes and passes `setTimeout` as the schedule. [../../electron-main/style/styles.ts](../../electron-main/style/styles.ts) opens a host for stylesheet writes and passes a schedule that throws, because that save does not defer. [../../scripts/verify-document-writer.mjs](../../scripts/verify-document-writer.mjs) runs the model checker on `DocumentWriter.cfg`. The `document-writer` CI job runs that script. `pnpm test` does not.
