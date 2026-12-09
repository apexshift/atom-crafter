# test/engine/

These tests lock the document state machine and the edit planner. The machine is `engine/document/machine.ts`. The host is `engine/document/documentHost.ts`. The planner is `engine/edit/planner.ts`. This folder does not own the Astro parser. It calls `engine/astro/` and checks the bytes that come back.

## What these tests lock

- `document-machine.test.ts` locks `step` and `startWrite`. An intent moves a clean document to editing and keeps the base digest. A later disk digest that differs moves to conflict and keeps the unwritten edits. `startWrite` enters writing only from editing. `WriteOk` returns to clean with the new digest. `WriteFailed` keeps the base and the bytes. `Resolve` from conflict edits against the disk digest. A document value has one of `clean`, `editing`, `writing`, `conflict`, or `failed`.
- `document-host.test.ts` locks `openDocument`. A save writes only when the disk digest still matches the base. A different disk digest writes nothing and leaves the document in conflict. A failed write leaves the document failed. A second save of the same bytes does not write again. `defer` keeps the latest callback and does not write. The machine source contains no `node:fs`, no `projectFs`, and no `setTimeout`.
- `edit-planner.test.ts` locks `plan` and `applySplices` on corpus pages. Changing one class, or removing one attribute, splices only those bytes, including across a paragraph that does not round-trip. An intent that changes nothing yields no splices. An unknown node is refused.

## How it relates to neighbors

`test/electron/roundtrip.test.ts` locks parse-then-serialize identity for the same corpus. This planner locks a smaller claim. One intent changes only its own bytes, even on a page that does not round-trip. The host test supplies read and write functions. The machine does not touch the disk.
