# electron-renderer/schema

Renderer-side type inference and form-shaping for the three kinds of data the
builder edits besides component props: plain HTML element attributes, JSON
"CMS" data files, and Astro content-collection entries. Everything here takes
some already-parsed input (an HTML tag name, a JSON value, a JSON Schema
object) and produces a descriptor an editor panel can render a field from —
none of it touches the filesystem or talks to the main process directly.

Note: the parsing of a component's `interface Props` / `Astro.props` that the
README's "Props" panel description refers to lives in
`engine/astro/propSchema.ts` (the host wrappers are
`electron-main/properties/readComponentProperties.ts` and
`electron-main/properties/propertyDefinitions.ts`), not here. This directory only covers the other
three data shapes. `elementSchemas.ts` deliberately mirrors the same
`{name, type, options, default}` shape used for those component props, so
`PropsPanel` can render both through one code path.

## Files

- [`elementSchemas.ts`](./elementSchemas.ts) — hand-written attribute schemas
  for built-in HTML tags (`button`, `input`, `img`, etc.), since plain
  elements have no `interface Props` to parse from. Also owns HTML content-model
  data used by the structure panel/tree: `HTML_TAGS` (insertable tag list),
  `VOID_TAGS`, `PHRASING_TAGS`, and `canContainTag()`, which decides whether a
  tag is legal as a direct child of another (fixed-children parents like
  `<ul>`/`<table>`/`<select>` are whitelisted; unknown/custom tags are always
  allowed — "better to allow than block a valid page"). `GLOBAL_ATTRS` lists
  attributes considered valid regardless of tag, e.g. when a tag is swapped.

- [`cmsSchema.ts`](./cmsSchema.ts) — turns arbitrary JSON files under `src/`
  into an editable "collection" with no config: `inferType()` guesses a field
  type from a raw value using regexes (image extension, hex color, ISO date,
  email, `tel:`/absolute-URL-only heuristic for links, long-string/newline →
  `longtext`); `collectionOf()` figures out whether a file is an array of
  items, a single wrapped array (`{ posts: [...] }`, remembering `rootKey` so
  writeback doesn't drop sibling keys), or a single settings object;
  `fieldsOf()` unions every item's keys and resolves type conflicts via
  `TYPE_RANK` (more specific type wins). Also has schema-editing helpers
  (`renameKey`, `dropKey`, `putKey`, `orderKeys`) that transform every item at
  a given `path` in one pass, and `duplicateItem`/`blankItem`/`blankLike` for
  the "add new" / "duplicate" UI actions.
  - Gotcha: `CmsExpr` / `EXPR_KEY` (`__expr`) is how a non-literal value in a
    data file or frontmatter (e.g. `new Date().getFullYear() - FOUNDED`) is
    represented — as `{ __expr: "<source text>" }` — so it round-trips instead
    of being silently coerced to a string or dropped. The same marker shape is
    produced/consumed independently in `electron-main/jsCollections.js`; if one
    side's marker format changes, the other must too.

- [`contentSchema.ts`](./contentSchema.ts) — the more involved file. Consumes
  the JSON Schema that the main process gets by asking zod to render a
  project's `content.config.ts` schemas (see `electron-main/content/introspect.mjs`),
  and turns it into one `ContentField` descriptor per form field. JSON Schema
  is validator-shaped, not form-shaped, so most of this file is reconciling
  that gap:
  - `unwrapNullable()` recognizes zod's `.nullable()` encoding (`anyOf: [X,
    null]`) and separates it from plain optionality — the module comment at
    the top explains why `required`/`nullable`/`default` are kept as three
    distinct states rather than collapsed into one "is this shown" flag.
  - `deref()` resolves `$ref`/`$defs` (zod's encoding of recursive schemas)
    and marks a cycle with `recursive: <defName>` instead of expanding forever;
    `describeField()` additionally hard-stops nested expansion past `depth > 6`
    as a second recursion guard.
  - `discriminatorOf()` detects a "tagged union" (every branch sharing one key
    that's a distinct literal) so the union can be shown as a type switcher
    instead of a raw oneOf.
  - `controlFor()` is the actual type→control mapping. Notably it infers
    *content intent* from field name via regexes when the schema alone can't
    say so: `MARKDOWN_KEYS`/`CODE_KEYS`/`LONG_KEYS` decide whether a bare
    zod `string()` renders as a one-line text input, a paragraph, a code box,
    or a markdown editor — the schema has no such distinction, so this is a
    heuristic, not a certainty. A string node with no resolvable `type` at all
    falls back to `'unknown'` (or `'text'` if nullable) rather than guessing.
  - `PATTERN_HINTS` translates a handful of known regex patterns into plain
    words for the UI; any pattern not in that list is shown as the raw regex
    (see `hintFor`/`fieldIssue`) — this list is necessarily incomplete and a
    reasonable place to extend when a new content schema pattern shows up.
  - `fieldIssue()` re-implements a subset of zod's validation client-side
    (length/pattern/range) so the UI can flag a problem while typing, without
    waiting on a round trip to the schema (full validation still happens via
    `validateContentEntry`, elsewhere).
  - `editsBetween()` diffs two entry values into a minimal list of changed
    paths, specifically so saving doesn't write a field's schema-default into
    a file that never had that key.

## How this fits with the rest of the app

Consumers are all under `electron-renderer/panels` and a couple of page-model files —
`CmsPanel`/`CmsView` and `ContentView` render forms driven by `cmsSchema.ts`
and `contentSchema.ts` respectively; `PropsPanel`, `StructurePanel`, and
`electron-renderer/primitives/ui/InsertSearch.tsx` use `elementSchemas.ts` for built-in tag attributes,
insertable-tag lists, and content-model validation; `electron-renderer/page/pageModel.ts`
and `src/insertTarget.ts` use it to decide legal drop targets while editing
the page's flat component/element list.
