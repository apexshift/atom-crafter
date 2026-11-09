# src/ui

Generic, reusable UI building blocks — not tied to any one panel or feature.
Consumers are `src/panels` and `src/style-panel` (which build the actual
feature surfaces: Assets panel, Style panel, History panel, etc.) and
occasionally each other. Nothing in here should import from `src/panels` or
`src/App.tsx`; the dependency runs one way.

A few files are the exception to "generic": [PanelRail.tsx](./PanelRail.tsx),
[PageSwitcher.tsx](./PageSwitcher.tsx), [WelcomeBackground.tsx](./WelcomeBackground.tsx),
[BranchActions.tsx](./BranchActions.tsx) and [FileStatus.tsx](./FileStatus.tsx) are
specific bits of chrome (the icon rail, the title-bar page switcher, the
welcome-screen shader backdrop, git status wording) that just don't have
another natural home — they live here because they're small, self-contained,
and shared across more than one caller.

## Every widget has an entry or a marker

Each component file (`.tsx`, not `*.examples.tsx`) here needs a sibling
`<Name>.examples.tsx` for the dev-only catalogue, or a one-line marker giving a
reason it has none:

```tsx
// consumer: the icon rail; specific chrome with one caller.
```

`test/catalogueCoverage.test.ts` enforces it, ADR-0005 style: a census of file
names and one comment line, and an empty reason does not count. Files that had
neither when the rule landed are listed in
[`../catalogue/missingExamplesBaseline.json`](../catalogue/missingExamplesBaseline.json).
That is a ratchet: a new file may not join it, and when a file gains an entry
or marker, remove it from the list (the test fails on a stale entry). Never add
to it. The five chrome files above carry the marker and are relocation
candidates.

**Why membership is by location here and by intent for shortcuts:** this rule
covers every component file in `src/ui/`, because a widget's home is
observable and the question is only whether it is documented. A shortcut's
registry membership ([ADR-0002](../../docs/adr/0002-registry-membership-by-intent.md))
cannot be read off where its listener sits, so it turns on what the binding is.

## Popups, dropdowns, menus

- [Select.tsx](./Select.tsx) — the app's replacement for native `<select>`. Renders
  `position:fixed`, flips up/down based on available room (via `popupBox`, also
  reused by other popups), and supports **live preview** via `onPreview`: the
  caller is called with each highlighted value as the pointer or arrows move, and
  with `null` when the list closes without a pick (revert signal). Search,
  headings, indentation, row actions, custom trigger input, and a `'link'`
  variant are all first-class props.
- [MoreMenu.tsx](./MoreMenu.tsx) — the `⋯` overflow menu, portaled to `<body>` so it isn't
  clipped by a scrolling row.
- [InsertSearch.tsx](./InsertSearch.tsx) — the ⌘F/⌘E quick-insert palette (components, HTML
  tags, loop/condition/text/etc "other" nodes), fuzzy-ranked via
  `../insertRank.js`.
- [CustomValueEditor.tsx](./CustomValueEditor.tsx) — the "expand to a big box" popover for a
  value that's outgrown its field (e.g. a `clamp()` of four variables). Opened
  by clicking a long/overflowing value or pressing `=` in any field; exports
  `isLong`/`doesNotFit` (does the value overflow its rendered field) so
  callers can decide when to offer it, and `withBinding` for swapping a
  `var(--x)` reference inside an expression without disturbing the rest of it.
- [ConfirmDialog.tsx](./ConfirmDialog.tsx) — in-app replacement for `window.confirm()`. Call
  the exported `confirmDialog({...})` function anywhere (it resolves a
  Promise); mount `<ConfirmHost/>` once near the app root. Destructive actions
  default focus to Cancel so Enter can't confirm them.
- [usePopupOpen.ts](./usePopupOpen.ts) — "is any popup open anywhere", detected by ARIA role
  (`menu`/`dialog`/`listbox`) via `MutationObserver`, not by tracking each
  popup's own state.
- [useDismiss.ts](./useDismiss.ts) — outside-click dismissal that also accounts for the
  canvas being a cross-origin-like iframe (clicks inside it don't bubble to
  `document`; detected via focus moving to an `IFRAME` and via `postMessage`
  from the preload script).
- [iframeDismissBridge.ts](./iframeDismissBridge.ts) — the other half of the iframe problem:
  replays a synthetic `pointerdown`/`mousedown` on the app's own document when
  the canvas reports a click, so every *other* component's plain
  outside-click listener (that doesn't use `useDismiss`) also closes.

If you're adding a new popup/menu and clicks inside the canvas need to
dismiss it, use `useDismiss` rather than rolling your own outside-click
listener — a bare `document.addEventListener('mousedown', ...)` won't hear
canvas clicks at all.

## Text/code/expression editors

All the editors below are **uncontrolled after mount** (a CodeMirror or
contentEditable instance owns the DOM); an external `value`/`syncValue` prop
is only pushed into the editor when it differs from what the editor already
has, so typing is never fought or interrupted. Key the component by node id
at call sites to force a reset when switching what's being edited.

### One CodeMirror story

There is one editing engine for code fields and one look for it:

- [CodeEditor.tsx](./CodeEditor.tsx) is the **full editing surface** — basicSetup, search,
  Tab-indents, language from a `language` prop. The code dock, CodeWindow, the
  content view's markdown code view, the style card and ClipPath's code all use
  it as-is (ClipPath passes `tokenHighlights`; it has no bootstrap of its own).
- [Code.tsx](./Code.tsx) is the **tiny read-only field** — a highlighted snippet
  (diffs, old versions), with everything that makes it an editor taken away.
  `languageFor(path)` maps extensions to a language. Snippets stay snippet-sized.
- [ExprInput.tsx](./ExprInput.tsx) and [StyleEditor.tsx](./StyleEditor.tsx) **compose
  extensions** on a bare `EditorView` (completion, chips, a declaration
  grammar) — they are fields with CodeMirror inside, not second editors. A new
  code-ish field does the same: add its own extensions plus the shared theme,
  never a copy of `CodeEditor`.
  - `ExprInput` is a one-line-ish JS expression field: scoped autocompletion
    (`completions` prop — only what's in scope, not JS globals) and **chips**,
    ranges drawn as atomic pill widgets via a `chip` (single string) or
    `chipsOf` (function of the whole text → ranges) prop. Clicking a chip fires
    `onChipClick`.
  - `StyleEditor` is a compact CSS-declaration-list editor (a `style="..."`
    attribute is declarations, not a stylesheet — `@codemirror/lang-css` parses
    that wrong, hence a small hand-rolled `StreamLanguage`). Exports
    `splitDeclarations`/`expandDeclarations`/`collapseDeclarations` for
    converting between the one-line attribute form and one-declaration-per-line
    editing form.
- [codeTheme.ts](./codeTheme.ts) is the **one home of the look**: `appTheme` (chrome,
  selection, search, tooltips) and `appHighlight` (token colours, all from
  `--color-code-*` tokens). Every surface above imports them from here; no editor
  reaches into another editor's file for chrome, and no file carries its own
  token colours.

Kept on purpose: the IDE stays on Monaco, because its markers are the
diagnostic source. There is no third engine.

### The other text fields

- [CodeWindow.tsx](./CodeWindow.tsx) — floating, draggable, resizable non-modal window
  wrapping `CodeEditor` (used for frontmatter/embeds).
- [BindInput.tsx](./BindInput.tsx) — contentEditable field for a prop value that mixes plain
  text and data bindings, rendered as `<span class="expr-chip" data-expr=...>`.
  Chips are atomic (Backspace takes the whole chip, via [chipKeys.ts](./chipKeys.ts)'s
  `deleteChipAtCaret`, also used by `ExprInput`/`RichContent`). Imperative API
  (`insert`/`replace`/`focus`) via `forwardRef`.
- [ClassInput.tsx](./ClassInput.tsx) — token editor for `class="..."` values: each class is a
  tag, typing filters a project-wide suggestion list, and clicking a tag with
  siblings in the same naming "family" (`gap-2`, `gap-4`, ... — same prefix up
  to the last `-`/`_`) opens a small live-preview picker to swap within that
  family.
- [RichContent.tsx](./RichContent.tsx) (26K, largest file here) — Webflow-style rich inline
  editor for a node's text children (`<strong>`/`<em>`/etc.), with a floating
  bubble toolbar on selection and the same data-binding chip machinery as
  `BindInput`. Emits plain `{kind, ...}` node lists (no ids — the app assigns
  those on write).

## Data / asset pickers

- [DataPicker.tsx](./DataPicker.tsx) — the "what can this bind to" tree (props, frontmatter
  consts, collections in scope), used inside the chip-click popovers above.
  Takes a pre-built tree from `../dataSuggest.js`; this component only owns
  open/closed state, search, and click semantics.
- [DynamicPicker.tsx](./DynamicPicker.tsx) — chooses which `getStaticPaths()` entry a dynamic
  route (`[slug].astro`) previews against. Thin wrapper over `Select` with no
  `onPreview` (each option is a full page navigation).
- [AssetField.tsx](./AssetField.tsx) / [AssetThumb.tsx](./AssetThumb.tsx) — `AssetField` is the `src=`/`poster=`
  editor: shows a thumbnail + name + dimensions + size for a chosen project
  asset, or a plain URL field for external ones (`showModeToggle` hides the
  Asset/URL switch when the host provides its own type control, e.g.
  `LinkField`). `AssetThumb` renders one thumbnail — images inline, videos as
  a hover-to-play muted loop, fonts registered via `FontFace` and previewed as
  "Aa", everything else a badge with the extension.
- [LinkField.tsx](./LinkField.tsx) — `href` editor with a segmented URL/Page/Section/Email/
  Phone/Asset type control that all compile to one string value; composes
  `Select` and `AssetField`.

## Lists, files, misc

- [useListReorder.ts](./useListReorder.ts) — pointer-based (not HTML5 drag-and-drop)
  drag-to-reorder for vertical lists; works across re-renders mid-gesture.
  Rows opt in via `rowProps(i)`/`rowClass(i)`; a control inside a row (button,
  input) blocks the drag from starting unless marked `data-drag-through`.
- [FileBrowser.tsx](./FileBrowser.tsx) — full-project file tree with fuzzy search
  (`fuzzyScore`/`search`, subsequence matching like `spi` → `src/pages/index`)
  and optional checkbox selection (folder checkboxes tick/untick everything
  under them, with indeterminate state). Used by both the commit picker and
  the History panel.
- [FileStatus.tsx](./FileStatus.tsx) — turns git's one-letter status codes (`A`/`M`/`D`/`R`/`C`/`U`)
  into words, since the app is meant to not require knowing git shorthand.
- [BranchActions.tsx](./BranchActions.tsx) — shared merge/delete buttons for a branch row;
  always visible (dim) rather than hover-only, and shown-but-disabled with a
  reason (not hidden) when an action doesn't apply to that row.
- [AutoTextarea.tsx](./AutoTextarea.tsx) — textarea that grows/shrinks to fit content (tracks
  value changes and width via `ResizeObserver`).
- [Button.tsx](./Button.tsx) / [Button.css](./Button.css) — the one button: icon-only (`icon` + `aria-label`) or
  text (`children`, optionally with `icon`), with `active` and `danger` states, skinned from `--button-*`
  tokens. Use it rather than a new ad-hoc button class; a consumer class adds layout only.
- [SegmentedControl.tsx](./SegmentedControl.tsx) / [SegmentedControl.css](./SegmentedControl.css) — the one
  segmented button bar, with a sliding indicator measured by `offsetLeft`/`offsetWidth` so it lands right
  under CSS zoom. `widthMode` is `fill` or `hug`; labels can be icons (`ariaLabel` per option). The style
  panel's `variant="field"` adds a chevron menu with a "Custom" free-value input, `!important` and
  `onCommit`/`onLiveCommit`/`onClear`. A segment click always commits, so a value shown from another
  selector can be applied to the picked one. `variablePicker` offers project variables on the custom field,
  and the menu clamps to the panel and opens upwards near its bottom. Used by the style panel and the IDE
  Design/Code `ModeToggle`; style extras are props, not a fork.
- [PopupSurface.tsx](./PopupSurface.tsx) / [PopupSurface.css](./PopupSurface.css) — the shared popup skin
  (fixed, scrolling, bordered panel) from `--popup-*` tokens. `Select`, `ClassInput`, the bind menus and the
  class-suggest list all use it; a consumer class adds sizing or stacking, never skin.
- [Tooltip.tsx](./Tooltip.tsx) / [Tooltip.css](./Tooltip.css) — the one custom tooltip: hover or focus
  after a delay, portaled to `<body>`, placed beside (or centred above/below) its anchor, one skin
  from `--tooltip-*` tokens. Pass `content={null}` to suppress it. Everything that wants a tooltip
  uses this — `ShortcutTooltip` is a consumer, not a second mechanism. Native `title` is left alone.
- [PropDocHint.tsx](./PropDocHint.tsx) — the "?" tooltip icon that surfaces a prop's own doc
  comment.
- [FluidBadge.tsx](./FluidBadge.tsx) — accessibility error/warning badge for fluid
  `clamp()` values that fail WCAG 1.4.4 zoom checks (math lives in
  `electron/cssVars.js`).
- [SectionBlock.tsx](./SectionBlock.tsx) — collapsible labeled section wrapper, optionally
  renamable, optionally marked with an "own"/"other" dot (used in the style
  panel to show which selector styles are inherited from).
- [PageSwitcher.tsx](./PageSwitcher.tsx) — title-bar searchable page switcher.
- [PanelRail.tsx](./PanelRail.tsx) — the left icon rail that toggles side panels. Registers
  its own `keydown` listener for all ten panel-toggle shortcuts (dispatched
  through `../shortcuts/matcher`), reading `AppModeContext` via a ref so the
  listener is registered once and never re-subscribed on mode changes.
- [WelcomeBackground.tsx](./WelcomeBackground.tsx) — WebGL shader backdrop for the start
  screen (cursor-reactive noise field). Self-contained; no state shared with
  anything else.
- [sound.ts](./sound.ts) / [soundScope.tsx](./soundScope.tsx) — the optional interface-sound
  feature (a soft note as a value is dragged/hovered). Off by default,
  nothing is constructed (no `AudioContext`) until the first note is played.
  `soundScope.tsx`'s `useSoundHere()` context flag scopes *which* parts of the
  UI may sound (currently the style panel and settings panel) — needed
  because `Select`'s popup portals to `<body>`, so DOM position can't
  answer "am I inside a sounding panel", but the React tree can.
- [chipKeys.ts](./chipKeys.ts) — shared Backspace/Delete-vs-chip logic, used by
  `BindInput`, `ExprInput`, and `RichContent`.

## Conventions / gotchas

- **Uncontrolled editors**: every CodeMirror/contentEditable component here
  (`CodeEditor`, `ExprInput`, `StyleEditor`, `BindInput`, `RichContent`) takes
  its initial value once on mount, then only re-syncs from props when the
  incoming value differs from what's currently rendered. Don't expect a plain
  controlled-input round-trip — feeding back an echoed `onChange` value is
  designed to be a no-op.
- **Live preview vs commit**: several controls (`Select` via `onPreview`,
  `ClassInput`'s family menu) apply changes immediately on hover/arrow for
  instant page feedback, then either keep or revert that change depending on
  whether you actually pick something. `Select` exposes this as `onPreview`:
  called with a value as the highlight moves, and with `null` when the list
  closes without a pick. Follow this pattern for new preview controls rather
  than only firing `onChange` on commit.
- **Chips are atomic**: anywhere a value embeds a data binding (`BindInput`,
  `ExprInput`, `RichContent`), the chip is drawn as one non-editable unit —
  `chipKeys.ts` centralizes the Backspace/Delete handling so this behaves
  identically everywhere.
- **The canvas is a real iframe boundary**: outside-click detection has to go
  through `useDismiss`/`iframeDismissBridge`, not a bare `mousedown` listener
  on `document` — clicks inside the preview iframe don't bubble to the parent
  document at all.
- **Popup positioning**: `Select.tsx` exports `popupBox()`, the shared
  above/below-flip + max-height logic; `MoreMenu` and `CustomValueEditor`
  reuse it rather than duplicating positioning math.
- **File extensions are mixed** (`.tsx`/`.jsx`/`.ts`/`.js` imports interchange
  freely, e.g. `Select.jsx` importing into a `.tsx` file) — this directory
  is mid-migration to TypeScript; don't be surprised importing a `.tsx`
  source via a `.jsx` specifier.
- Sound, class-family menus, and fluid badges all have unusually long
  in-code prose comments explaining *why* a UX decision was made (not just
  what the code does) — worth reading before changing behavior, since the
  reasoning often isn't obvious from the diff alone.
