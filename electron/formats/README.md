# electron/formats/

The editors live in [`engine/formats`](../../engine/formats). Each file here re-exports that module. Callers still import `electron/formats` until issue 1079.

Per-format, **diff-minimal** editors: given a file's text and a path/value
edit, patch just the span that changed and return the file otherwise
byte-identical. Used by `../content/contentEntries.ts` (content-collection
entries) and other capabilities that write CMS data files where the file is
hand-authored and reviewed by a human, and a naive parse-mutate-stringify
round-trip would blow up the diff (reordered keys, reformatted arrays, lost
comments).

Every module exposes the same shape: a `*Edit` type (`{ path, value, rename?
}`, `path` being an array of keys/indices locating the value) and read/write
functions that operate on raw text, not on a parsed-then-reserialized
document.

## Files

- [json.ts](../../engine/formats/json.ts) — parses into spans and replaces only the changed
  value's span. Key order, indentation, blank lines and stray keys Astro
  ignores (like `$schema`) survive untouched.
- [yaml.ts](../../engine/formats/yaml.ts) — edits the `yaml` package's document node tree in
  place rather than dumping a fresh document. A scalar that keeps its type is
  written into its existing node (so a block scalar stays a block scalar, a
  quoted string stays quoted); anything else goes through the document,
  which quotes defensively (needed so a string like `draft: true` round-trips
  as a quoted scalar, not literal YAML).
- [toml.ts](../../engine/formats/toml.ts) — reads with a real parser (`smol-toml`) but writes by
  locating the key's value text wherever it lives (inline table, sub-table,
  multi-line array) and replacing only that text — re-emitting the whole
  document would normalize inline tables into `[section]` blocks and drop
  comments.
- [csv.ts](../../engine/formats/csv.ts) — rewrites only the row that changed, and within it only
  the cells that changed; untouched cells keep their exact source text
  (quoting included), since a quoted and bare cell with the same value are
  the same data but different bytes.
- [ndjson.ts](../../engine/formats/ndjson.ts) — one JSON object per line; a record is rewritten
  by rewriting its line, never pretty-printed (a record split across lines
  would break the format's own invariant).
- [frontmatter.ts](../../engine/formats/frontmatter.ts) — YAML frontmatter over a markdown/MDX/
  Markdoc body. Delegates the frontmatter block itself to yaml.ts; the body
  (which can hold JSX, imports, `{% tags %}`, anything) is never touched
  beyond replacing its own span when explicitly edited.
- [transplant.ts](../../engine/formats/transplant.ts) — the shared trick behind yaml.ts/toml.ts:
  when a format can only be *written* via a full-document serializer (which
  has its own opinions — unfolding scalars, re-padding flow lists, changing
  quote style), serialize both the untouched and the edited document, diff
  those two outputs against each other (not against the original text), and
  splice just that hunk into the real original. Both serializations share the
  same opinions, so they cancel out and only the real edit remains.

## Gotcha

These modules assume they're the only path that writes the file — nothing
here re-validates that the rest of the document still parses after a patch.
Callers (contentEntries.ts, jsCollections.ts) are responsible for round-trip
testing; see `../../scripts/roundtrip-report.js` for the astro-page
equivalent of that check (parser, not formats — but same idea).
