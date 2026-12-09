# engine/formats/

Edits JSON, YAML, TOML, CSV, NDJSON, and YAML frontmatter as text. Each format exports `parseData`, a `DELETE` symbol, and `applyEdits`. This directory does not decide which file is a content entry, and it does not write the file.

`yaml.ts` reprints with the `yaml` package, then `transplant` copies that change onto the original lines so a comment can stay. When a hunk cannot be mapped back onto those lines, `transplant` returns the reprinted text.

## Files

- `transplant.ts` copies line changes from a before and after pair onto a third, original string.
- `json.ts` parses with its own scanner so `applyEdits` can splice the original text. `parseData` uses `JSON.parse`. `indentUnit` reads the indent. An empty path replaces the document.
- `yaml.ts` edits a YAML document. `roundTrips` reports whether a canonical print matches the text. `applyEdits` returns that print when the text was already canonical, and otherwise calls `transplant`.
- `toml.ts` reads values with `smol-toml` and patches the original text from a line index. `parseData` is `TOML.parse`.
- `csv.ts` treats the first row that is not blank and does not start with `#` as the header. `parseData` returns row objects keyed by that header. `DELETE` on a row drops the line. `DELETE` on a cell clears it. Blank lines and `#` lines stay as written.
- `ndjson.ts` parses one JSON value per line. Blank lines and `//` comments stay as written. `parseData` drops a line whose value is falsy, and the first path segment indexes parsed records rather than file lines. A touched record is rewritten with `JSON.stringify`.
- `frontmatter.ts` reads a leading `---` block as YAML and leaves the body alone unless `applyEdits` is given a new body. `DELETE` is the same symbol as in `yaml.ts`. A file with no frontmatter gains a block when the edit list is not empty.

## How it relates to neighbors

[../../electron-main/content/contentEntries.ts](../../electron-main/content/contentEntries.ts) calls these modules and writes the text with `replaceProjectText`.
