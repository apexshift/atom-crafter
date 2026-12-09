---
name: verify-document-writer
description: >
  Check the document machine for a lost update, a dropped or double-applied
  edit, and a second write of the same bytes. Use when a change touches
  engine/document/machine.ts or engine/document/DocumentWriter.tla.
---

# Verify the document writer

A save must not land on a file that changed underneath the edit. Each stored edit is written once. The same bytes are not written again after that save lands.

The check is a TLA+ model of `engine/document/machine.ts`, run with TLC 1.7.4. The question is which orders of edit, disk change, and save can happen. A model checker answers that. TLC is the checker this repo can run with Java 11 or later.

## Properties

NoLostUpdate. A write record stores the disk digest it saw, and that digest equals the base. Harm. The save overwrites someone else's bytes.

EveryIntentOneOutcome. An editing document still holds its edit. A conflict still holds that edit. The edit is in at most one write record. Harm. The edit vanishes, or it is saved twice.

NoStaleRewrite. Two write records do not carry the same bytes. Harm. A later save writes bytes that already landed. That later save is the style-block rewrite in `writePageText`.

## When a change is in scope

The covered code is `step`, `startWrite`, `onIntent`, `onDisk`, `onWriteOk`, `onWriteFailed`, and `onResolve` in `engine/document/machine.ts`. A change to `engine/document/DocumentWriter.tla` or `engine/document/DocumentWriter.cfg` is in scope too. A change anywhere else is not.

Sync commit: `8958bd12cd0f09bb7db41d70d6b41bad00771c55`. That commit is the last one at which this description was confirmed against those functions. If `engine/document/machine.ts` has changed since that commit, read the diff before trusting a pass. Move the sync commit forward only after you confirm that this skill still describes the code at the new commit.

## Run

`pnpm verify:document-writer`

That runs `scripts/verify-document-writer.mjs` on `engine/document/DocumentWriter.cfg`. The constant `Bug` there is `none`. `pnpm test` does not run this check.

Java 11 or later must be on `PATH`, or set `JAVA` to the binary. The script uses TLC 1.7.4. It downloads `tla2tools.jar` into `node_modules/.cache/tlc/` and checks the sha256 `936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`. Set `TLA2TOOLS` to skip the download.

Read a result with `/statechart`. Pass it the spec, `DocumentWriter.cfg`, and `engine/document/documentWriter.view.mjs`.

## Bounds

The model stores one edit, the string `edit`. It uses two digests, `d0` and `d1`. It keeps at most two write records. A second edit after a save is outside the model. `Intent` is disabled once a write record exists.

`DiskChanged` while `writing` or `failed` leaves the document and the model disk unchanged. That matches `onDisk`. `Intent` in those states leaves the document unchanged. That matches `onIntent`. The edit is not stored, so EveryIntentOneOutcome does not count it.

`WriteOk` sets the model disk to the new digest. `onWriteOk` only sets the document digest. The disk update is the write that just landed.

`writePageText` in `electron-main/parse/pages.ts` is not in the model. A pass does not describe that function. The style-block path reloads canvas style modules from the document host timer and does not write the page a second time.

The document host is not in the model. `StartWrite` is `startWrite` from `editing`, and only when the disk digest equals the base.

## How to read a failure

A product bug is a trace you can replay on `step` or `startWrite`. The write's disk digest differs from its base, a stored edit is gone, the same edit is in two write records, or two write records have the same bytes.

A modeling error is a TLC parse failure, or a step that `machine.ts` does not have. Fix the model, not the property.

Do not drop a property to make a red run green. Narrow a property only when the machine is intended to allow that step, and write that intention here.

## Broken variants

`DocumentWriter.cfg` sets `Bug` to `none` for the pass. These four constants are the broken machine. Each one enables an action the passing machine does not take.

| `Bug` | Action | Breaks |
| --- | --- | --- |
| `writeDespiteDisk` | `WriteDespiteDisk` saves from `conflict` | NoLostUpdate |
| `dropIntent` | `DropIntent` clears the stored edit | EveryIntentOneOutcome |
| `applyTwice` | `ApplyTwice` records the same edit in a second write | EveryIntentOneOutcome |
| `staleRewrite` | `StaleRewrite` appends the same bytes again | NoStaleRewrite |

Run one with `DOCUMENT_WRITER_BUG=dropIntent pnpm verify:document-writer`. The command exits 0 when that variant breaks the invariant named in the table. It exits non-zero when the variant passes, or when it breaks a different invariant.

## Chart

`/statechart` on the passing config draws five states: Clean, Editing, Conflict, Saving, and Save failed. The arrows are you edit, the file changes on disk, you save, you keep your edit, the save lands, the save fails, and you retry the save.

The chart omits steps that stay in one status. Those are a disk change that leaves the document clean, a disk change that still matches the base, a disk change that only updates the digest stored in conflict, and a disk change during a save or after a failed save.

## After an intended change

When `machine.ts` changes on purpose, update the model in the same change. Run `pnpm verify:document-writer`. Read the chart with `/statechart`. Update the sync commit only after the model still matches the functions named above.

`/maintain-formal-verification-skill` is how you bring this check back in line when the covered code changed and nobody re-ran it.
