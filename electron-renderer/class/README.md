# electron-renderer/class

Small, focused module for reasoning about CSS *class names* on page-model nodes — not
about generating utility classes or the style model itself (that lives in
[electron-renderer/features/style-panel](../features/style-panel) and [electron-renderer/primitives/tokens](../primitives/tokens)). This directory answers
three narrower questions: what does the live preview say an element rendered with, what
classes does a node's source literally name, and how do you add one more class name to a
node's `class`/`class:list` prop without breaking whatever syntax it's already written in.

Three files, no barrel/index — each is imported directly (`App.tsx`, `page/pageModel.ts`,
`panels/StructurePanel.tsx` are the current consumers).

## Files

### [liveClasses.ts](./liveClasses.ts)
Maps the class list the running Astro preview reports per DOM path (`classesByPath`,
keyed by `"1.0.2"`-style child-index paths) back onto page-model node ids
(`liveClassesById`). This is what Structure uses to label a node with
its *actual* rendered classes rather than just its source.

The non-obvious part: `<Fragment>` and `<slot>` don't render an element of their own — the
DOM path the preview reports for them actually belongs to whatever element is nested
inside. `rendersOwnElement(node)` is the guard used to skip attributing that element's
classes to the Fragment/slot node itself. Without it, the structure would draw a
component's own root as if it were a child of the Fragment that placed it.

### [classNames.ts](./classNames.ts)
Extracts the *static* class names from a node's source (`elementClasses`), and picks a
display label for a node (`elementLabel`: named slot's name, else first class, else tag
name).

Handles both `class="a b"` and Astro's `class:list={[...]}` array syntax. For
`class:list`, only whole-entry string literals count as guaranteed classes — a literal
that's just part of a condition (`gap !== "8" && ...`) is deliberately excluded, since it
doesn't always apply. Includes a hand-rolled comma splitter (`topLevelParts`) that tracks
quote/bracket depth so entries containing nested calls/arrays/commas aren't split
incorrectly. Dynamic/conditional/prop-derived classes are intentionally *not* resolved
here — those only show up via the live preview (see `liveClasses.ts`), because whether
they apply depends on how the component instance was called.

### [classAttr.ts](./classAttr.ts)
Given a node's props and a class name, computes the prop write needed to add that class
(`withClass`), or tells you it's already present (`hasClass`). This is what runs when a
user types a new class into the style panel and the target element needs to actually
carry it.

Key behavior/gotchas:
- It edits in place, preserving whatever form the source already uses: a plain
  `class="a b"` string gets the word appended; a `class:list={[...]}` array gets a new
  quoted entry appended (matching existing indentation/trailing-comma style if the array
  is broken across lines); a `` class={`...`} `` template literal gets the word appended
  inside the backticks.
- If the class prop is something it can't safely extend without guessing intent — e.g.
  `class={cx(a, b)}` or `class:list={props.something}` that isn't literally written as an
  array (though the latter is upgraded by wrapping it: `[${text}, "new-class"]`) — `null`
  is returned rather than attempting a rewrite, and the caller is expected to surface
  that as "can't edit this."
- `withClass` returns `null` both when it *can't* write and when the class is *already
  there* — callers must check `hasClass` first if they need to distinguish "no-op because
  already present" from "no-op because unsupported."
- `namesIn` (used by `hasClass`) extracts names from *any* prop shape including plain
  expressions, by regexing quoted/templated string content — it's intentionally looser
  than `classNames.ts`'s `elementClasses`, since it only needs to check membership, not
  produce a definitive class list.

## Relationship to sibling dirs
`electron-renderer/class` only handles the "what classes does/should this node have" bookkeeping on the
page-model side. Actually compiling a style model into class names, or deciding which
utility classes to generate, is [electron-renderer/features/style-panel](../features/style-panel) and
[electron-renderer/primitives/tokens](../primitives/tokens)'s job. The types these files operate on (`Node`, `PropValue`) are
defined in [electron-renderer/page/pageModel.ts](../page/pageModel.ts).
