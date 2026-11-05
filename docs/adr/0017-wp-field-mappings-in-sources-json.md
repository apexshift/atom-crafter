# ADR-0017: WP field mappings stored in sources.json

**Status**: Accepted

## Context

WP Collection Schemas (the ordered set of WP Field Mappings per content type) need a persistence home. Three options were considered:

1. **Extend `sources.json`** — add a `schemas` record to `SourceEntry`, keyed by `restBase`.
2. **Separate `mappings.json`** — a new `.atomcrafter/mappings.json` file alongside `sources.json`.
3. **Inline in `wordpress.ts`** — the mapping _is_ the generated transform function; no separate config file.

## Decision

Store WP Collection Schemas inside `sources.json`, as a `schemas: Record<restBase, WpCollectionSchema>` on each `SourceEntry`.

## Rationale

- **Colocation**: the schema belongs to its source. A content type's field mappings are meaningless without the source URL and `restBase` they describe. Keeping them in one file makes the relationship explicit and prevents orphaned mapping files if a source is removed.
- **Single write path**: `sourcesJson.ts` already owns the read/write lifecycle for `sources.json`. Adding `schemas` reuses that path with no new file I/O code.
- **Atomic updates**: saving a new mapping and updating `contentTypes` in the same source entry is a single write; a separate file would require two coordinated writes.

Option 2 (separate file) was ruled out because it splits logically coupled data and creates a synchronisation problem on source removal. Option 3 (inline in generated code) was ruled out because generated files are overwritten on sync; storing config in them is fragile.

## Consequences

- `SourceEntry` grows a `schemas?` optional record. Absence means no mappings have been defined (backward compatible).
- The `sourcesJson.ts` read/write layer must be updated to validate and round-trip `schemas`.
- If a source is removed, its schemas are removed with it — no orphan cleanup needed.
