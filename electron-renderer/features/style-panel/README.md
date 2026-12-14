# style-panel

This directory owns the style inspector, the class labels in [`class/`](./class/README.md), the breakpoint list in [`breakpoints/`](./breakpoints/README.md), `BreakpointManagerPopover.tsx`, and `ColumnGuidesModal.tsx`. `engine/class/classAttr.ts` writes a class onto a node. The page model imports it.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives, stores, and other features do not import this directory. `electron-renderer/app` passes class labels into the structure panel and passes breakpoint actions into the canvas store. `PreviewPane` opens the breakpoint manager and the column guides modal.

The dedicated UI for editing CSS on the currently-selected canvas element:
properties, values, colors, gradients, shadows, transforms, filters,
grid/flex layout, and per-breakpoint / per-state (`:hover`/`:focus`/`:active`)
variants. Root component file is still `EmbedEditor` (hook filenames similarly);
hot-path types/APIs use Style surface vocabulary (`StyleDoc`, `StyleSource`,
`hostCanvasApi`). See the "Naming" section below.

## Entry point

[`index.tsx`](./index.tsx) just re-exports [`EmbedEditor.tsx`](./EmbedEditor.tsx),
the panel's root component. It is a host: it composes one hook per concern
and renders [`StyleCard.tsx`](./StyleCard.tsx). The hooks, in the order it calls them:

- [`useSaveState.ts`](./useSaveState.ts) — busy flag, save error, fallback notice,
  and page-embed edits held while a component is open.
- [`useEditTarget.ts`](./useEditTarget.ts) — what is being edited: picked selector,
  query context, interaction state.
- [`useNativeModel.ts`](./useNativeModel.ts) — the element's native class styles,
  their reads, and the serialized native write primitives.
- [`useClassSync.ts`](./useClassSync.ts) — hides just-removed classes, re-resolves
  when classes change, puts a typed lone class on the element.
- [`useEmbedScan.ts`](./useEmbedScan.ts) — resolves the selection against the
  embeds and keeps that view fresh; [`useEmbedContent.ts`](./useEmbedContent.ts)
  reads the embeds themselves.
- [`useStyleContexts.ts`](./useStyleContexts.ts) — the contexts an element can be
  edited in, and following the canvas breakpoint.
- [`useRuleEdits.ts`](./useRuleEdits.ts) — writes to an existing embed rule.
- [`useSelectorChoice.ts`](./useSelectorChoice.ts) and
  [`useSelectorChips.ts`](./useSelectorChips.ts) — choosing the active selector,
  the chip list, and the styled default for a new element. `lib/element-chip.ts`
  says which element chip the element gets. The element chip is always first and
  every new selection starts on it. An element that should have an element class
  but has none shows a dashed pending chip, and its first committed edit adds a
  new element class and writes there. A live scrub never adds the class.
  Clicking the active element chip shows the winning values read-only. Clicking
  an active shared chip returns to the element chip. A state or pseudo-element
  preset attaches to the active chip, so `:hover` on the element chip edits the
  element class's `:hover`. On the pending chip the preset is recorded, the panel
  shows that state, and the first edit mints the class with the state attached. With several
  elements selected, the only other chips are the classes every selected element
  has (`lib/element-chip.ts` `sharedClasses`). Tag, attribute and complex chips are
  hidden. A component instance whose
  component does not accept `class` shows a notice with Open component.
- [`useEmbedSource.ts`](./useEmbedSource.ts) — the "create styles in" picker, for shared classes.
- [`useResolvedStyle.ts`](./useResolvedStyle.ts) — the cascade for the edit target,
  and which layer an edit lands in.
- [`useBreakpointDots.ts`](./useBreakpointDots.ts) — writes the breakpoints that
  differ to the style store for the canvas's magenta dots.
- [`useStyleWrites.ts`](./useStyleWrites.ts) — where `setProp` / `clearProp` /
  `liveSetProp` send an edit. Routing for create / commit / clear / live is
  documented in [`lib/style-write.ts`](./lib/style-write.ts) (style-write façade);
  sections must not invent a fourth write path. A new rule whose selector targets
  an element class goes to the element stylesheet, `src/styles/elements.css`,
  whatever the "create styles in" picker says. The file is created on that first
  write, and the open file is made to import it. Before a committed edit, a
  rule in the element stylesheet whose class is no longer an element class,
  because someone edited it by hand, moves into `ac.shared` of a project
  stylesheet ([`lib/broken-element-classes.ts`](./lib/broken-element-classes.ts)).
  The move is its own undo step, and a notice names the class.
  With several elements selected, the panel edits the anchor, the last one
  selected. A committed edit on the element chip writes the same declaration to
  each selected element's own element class, in one write and one undo step. A
  selected box element with no element class gets a new one in that step. Live
  preview while typing touches only the anchor and records no undo step of its
  own.
- [`useQueryEdits.ts`](./useQueryEdits.ts) — adding and renaming queries.

StyleCard lays out the panel and renders every section below, using:

- [`SelectorPicker.tsx`](./SelectorPicker.tsx) — the selector chip well and input.
- [`ClassRename.tsx`](./ClassRename.tsx) — the Rename button on the active class chip, and the name field with its live check. [`classRenamePreview.tsx`](./classRenamePreview.tsx) asks main for the preview and shows it in a confirm dialog before the rename runs. [`useHostClassList.ts`](./useHostClassList.ts) keeps a project class list in step with the host.
- [`QueryForms.tsx`](./QueryForms.tsx) — the add-query and rename-query forms, and
  the query suggestions they offer.
- [`DeclarationRows.tsx`](./DeclarationRows.tsx) — the value field, property
  autocomplete, add-property row and resolved property row.
- [`ProvenancePopover.tsx`](./ProvenancePopover.tsx) — which selectors set a property.
- [`OverrideNote.tsx`](./OverrideNote.tsx) — the note in a property label's menu
  when another selector wins. [`lib/overridden-by.ts`](./lib/overridden-by.ts)
  names the winner. When it is this element's element class the note reads
  Overridden by this element and jumps to the element class in the viewed state.

EmbedEditor takes no props. What it needs from the app arrives through the
three layers below.

## Host state: store, context, reader

The panel has one notification system for app state, the style store. There
is no module singleton to read or subscribe to.

- **Style store** ([`useStyleStore.ts`](./useStyleStore.ts), ADR-0010) — host
  data `StylePanel` writes in (project, page model, selection, canvas active breakpoint,
  stylesheets, history tick, classes) and the one field the panel writes back,
  `differingBreakpoints`. `StylePanel` also stores the host callbacks here
  (`writeStyleNode`, `addClass`, `recordUndo`, …) through `setHostCallbacks`,
  which never notifies: a new function identity is not a data change.
- **Host reader** ([`lib/host-reader.ts`](./lib/host-reader.ts)) —
  `{ getState, subscribe }`, the seam lib code and panel hooks read host data
  and callbacks through. Plain lib functions take it as an argument; hooks get
  it from `useHostReader()`. [`styleStoreReader.ts`](./styleStoreReader.ts) is
  the production adapter and the only module binding the seam to the store;
  its `subscribe` notifies on a microtask because `StylePanel` writes during
  render. Tests pass a fake (`test/helpers/fakeHostReader.ts`).
- **StylePanelContext** ([`StylePanelContext.tsx`](./StylePanelContext.tsx),
  ADR-0011) — the panel's own in-flight state and write operations (`read`,
  `setProp`, `clearProp`, `liveSetProp`, the active selector…), provided by
  `StyleCard` to every section.

Shift/Option held while the canvas has focus reach the panel through
[`lib/modifiers.ts`](./lib/modifiers.ts): `PreviewPane` forwards them from the
canvas frame, and `SpacingBox` reads them.

## The compiled style model (read this first)

[`lib/style-model.ts`](./lib/style-model.ts) is the core of how edits become
CSS (issue #212). Ordinary property edits no longer patch the hand-authored
postcss AST directly. Instead they write into an in-memory JSON model
(`selector → breakpoint|state → prop → value`) that gets recompiled
wholesale into a deterministic block of real CSS on every edit, spliced back
between two marker comments (`/* atomcrafter:model */ ... /* /atomcrafter:model */`)
in the same `<style>` region the panel already reads/writes. The block is
built from real postcss nodes, never by string-concatenating a value into CSS
text, so an edited value can never break out of its declaration.

The first time an edit touches a property that already has a hand-written
declaration, that one declaration is "claimed" (removed from the AST) into
the model — everything else in that rule is left untouched. Only "simple"
rules are in scope: a direct child of the region root or a root-level
`@media` matching a project breakpoint, with a lone tag/class/attr selector
and at most one state pseudo. Nested CSS, custom queries, grouped/complex
selectors, and multi-pseudo selectors (`:active:hover`) fall back to the old
direct AST-patch path (`lib/css.ts`'s declaration helpers), unaffected.

In a layered stylesheet, one whose first rule is the order line
`@layer ac.reset, ac.framework, ac.theme, ac.shared;`, the region root above
means its one `@layer ac.shared { … }` block. Everything the panel writes goes
in that block: the model block, a new rule, a new query and a new nest.
[`lib/css-layers.ts`](./lib/css-layers.ts) finds the block, and the first write
creates it right after the order line. A rule outside the block is edited
where it is and is never claimed. A stylesheet without the order line is
written as before. See [ADR 0020](../../../docs/adr/0020-element-class-wins-by-cascade-layer.md).

[`lib/cascade.ts`](./lib/cascade.ts) turns the raw matched rules into a
rule-centric `RuleModel`: one card per matching rule, with per-declaration
cascade status (`winning` / `overriddenBy`) computed via `!important` →
cascade layer → specificity → document-order. Each `ParsedRule` carries the
dotted `@layer` name it sits in (`layer`, null when unlayered). An unlayered
rule, which is every element-class rule, beats every layer. The `ac.*` layers
rank in `CSS_LAYERS` order, a later one winning, and any other layer ranks below
`ac.reset`. `!important` reverses the layer order. [`lib/resolved.ts`](./lib/resolved.ts)
re-projects that `RuleModel` for one context (base or a breakpoint query),
one state, and the currently-picked selector, answering per property: does
the *picked* selector set it (blue) or only some other selector (orange), and
who wins. `lib/cascade.ts`'s `compareCascade` is shared by both so they never
disagree about a winner.

## Naming: Style surface vs legacy file names

- Hot-path types/APIs (#799): `StyleDoc` / `StyleSource` / `StyleScan`,
  `writeStyleDoc` / `loadStyleDocs`, `hostCanvasApi` / `hostClassToCss`,
  `navigateToStyleSource`. Prefs keys are `atomcrafter.*` (legacy keys migrate
  on read — see `tool-prefs.ts` / `storage.ts`).
- File/hook names may still say Embed (`EmbedEditor`, `useEmbedScan`,
  `lib/embed-sources.ts`) — module paths, not the public style vocabulary.
- "Native" (`lib/native-styles.ts`, `SourceKey = 'embed' | 'native'`) is a
  retired designer Style API path; `nativeStylingAvailable` is forever false
  after #797.

## Breakpoints and the responsive indicator

[`lib/native-styles.ts`](./lib/native-styles.ts) holds the breakpoint
cascade-order math (which breakpoint is base, media query direction for
narrower/wider entries, paused-breakpoint handling). [`lib/responsive-indicator.ts`](./lib/responsive-indicator.ts)
computes which *other* breakpoints have their own authored values that would
render differently from the currently-viewed one — that's the magenta
"responsive control indicator" dot on the canvas breakpoint buttons (see
CONTEXT.md). This is a different question from the blue/orange property-label
coloring: the dot is about breakpoints disagreeing with each other, blue/orange
is about which selector, at the editing breakpoint, sets a property.

Pausing a breakpoint keeps its authored values in the compiled model but
serializes them under a never-matching media query
(`(atomcrafter-paused: <id>)`) so they survive an unpause losslessly without
the browser ever applying them (`lib/style-model.ts`).

## Sections (the panel's visible groups)

Each section is a self-contained control cluster reading/writing the resolved
model for its own slice of CSS properties. Non-trivial ones:

- [`SizeSection.tsx`](./SizeSection.tsx), [`SpacingBox.tsx`](./SpacingBox.tsx) / [`SpacingSection.tsx`](./SpacingSection.tsx) — width/height/overflow, and the nested margin/padding "box" (two frames, one shared editor popover, classic).
- [`LayoutSection.tsx`](./LayoutSection.tsx), [`GridControls.tsx`](./GridControls.tsx), [`GridSettings.tsx`](./GridSettings.tsx), [`GapControl.tsx`](./GapControl.tsx), [`FlexChildSection.tsx`](./FlexChildSection.tsx), [`DisplayControl.tsx`](./DisplayControl.tsx), [`DirectionControl.tsx`](./DirectionControl.tsx), [`AlignControl.tsx`](./AlignControl.tsx) — display/flex/grid controls. `lib/grid-template.ts` models `grid-template-columns/rows` as an ordered per-track list (expanding `repeat()`, dropping line names on read; writing back an explicit list since the native API drops some CSS functions on write).
- [`TypographySection.tsx`](./TypographySection.tsx) — also exports shared primitives (`StackedField`, `LiveInput`, `PropLabel`, `GroupLabel`, `displayOf`) that `FlexChildSection.tsx` and `GapControl.tsx` reuse; not a clean layering, worth knowing when tracing imports.
- [`BordersSection.tsx`](./BordersSection.tsx), [`BackgroundSection.tsx`](./BackgroundSection.tsx) (with [`GradientEditor.tsx`](./GradientEditor.tsx) and `lib/background.ts`, `lib/gradient.ts`) — background is a multi-layer model (`background-image` layers + parallel `-size`/`-position`/`-repeat`/`-attachment`), parsed/serialized by splitting only on *top-level* commas so gradients/`rgba()` survive.
- [`PositionSection.tsx`](./PositionSection.tsx) — position/inset/float/clear, plus [`clip-path/ClipPath.tsx`](./clip-path/ClipPath.tsx) (large: a full visual clip-path editor — polygon/circle/ellipse/inset/shape() — with its own coordinate model; CSS parse/format and SVG import live in the pure [`clip-path/css/`](./clip-path/css/index.ts) package; handle/drag geometry and snapping in the pure [`clip-path/pointer/`](./clip-path/pointer/index.ts) package; the throttled apply/clear write sink in [`clip-path/write/`](./clip-path/write/index.ts). The editor opens on the `value` the Effects section resolves and writes only through its `onApply`/`onClear` — the panel owns the target selector, breakpoint and undo).
- [`EffectsSection.tsx`](./EffectsSection.tsx) — shadows ([`ShadowFields.tsx`](./ShadowFields.tsx)), filters ([`FilterFields.tsx`](./FilterFields.tsx), `lib/filter.ts`), transforms ([`TransformSettings.tsx`](./TransformSettings.tsx), `lib/transform.ts`, `lib/transform-settings.ts` — note the two distinct "perspective" concepts documented at the top of that file), transitions (`lib/transition.ts`) and easing ([`EasingEditor.tsx`](./EasingEditor.tsx)). `box-shadow.ts`/`text-shadow.ts`/`transform.ts`/`transition.ts`/`filter.ts` all share one pattern: parse a comma- or space-separated CSS list into an ordered layer array (index 0 = first/top), split only on top-level separators, serialize back. `lib/hideable.ts` lets a layer be disabled without deleting it (comments it out in place) so "is this blur doing anything?" is reversible.
- [`ProvenanceList.tsx`](./ProvenanceList.tsx) — the popover listing every selector contributing to a property (the orange-label click target); provides an `EmbedNav` context so any nested list can jump the canvas to a contributor's source embed without prop-drilling.
- [`VariableConnect.tsx`](./VariableConnect.tsx) — wraps a value field to add a variable-picker affordance (project CSS custom properties), inserting into an expression (e.g. inside `calc()`) rather than clobbering it (`lib/insert-binding.ts`).

## `components/` — generic, style-panel-local widgets

- [`ColorPicker.tsx`](./components/ColorPicker.tsx) — the color picker popover (saturation/brightness square, hue/alpha sliders, eyedropper, hex/rgb/hsl fields). HSVA is canonical internal state; output notation mirrors whatever the value was already written in. Registers its own `keydown` for Escape — explicitly marked `// widget-local:` per the shortcuts-registry convention (CONTEXT.md calls this file out by name as the canonical widget-local example, distinct from a registry-tracked global shortcut).
- [`FieldLabel.tsx`](./components/FieldLabel.tsx) — the reusable "blue when set" property caption: dim when empty, an active pill when set, click opens a reset menu, Option/Alt-click resets immediately. Also widget-local Escape handling.
- [`PropertyLabelTip.tsx`](./components/PropertyLabelTip.tsx) — the body of the tooltip naming which CSS propert(ies) a label writes (shown by the shared `Tooltip`), plus `ProvenanceLabel`, the shared orange-label button (opens the provenance popover) used by every section.
- The dropdown and segmented-button-bar widgets the sections share live in generic UI: [`ui/Select.tsx`](../ui/Select.tsx) and [`ui/SegmentedControl.tsx`](../ui/SegmentedControl.tsx).
- [`useScrub.ts`](./components/useScrub.ts) — pointer-drag-to-change-number behavior, shared by nearly every numeric field.
- [`ColorSwatch.tsx`](./components/ColorSwatch.tsx), [`DragSlider.tsx`](./components/DragSlider.tsx), [`LiveInput.tsx`](./components/LiveInput.tsx), [`PositionGrid.tsx`](./components/PositionGrid.tsx), [`ClassPicker.tsx`](./components/ClassPicker.tsx), [`CodeEditor.tsx`](./components/CodeEditor.tsx) — smaller single-purpose widgets (swatch button, drag-scrub number field, live-updating input, a 9-point origin grid, class token picker, syntax-highlighted code area).

## `lib/` — non-UI logic

Besides the model/cascade/resolved/native-styles/embed-sources files above:

- [`host.ts`](./lib/host.ts) — host types (`HostNode`, `SpacingHover`; re-exports `UndoCommand` from `engine/page/history.ts`) and page-model walks (`walkNodes`, `findNode`, `propText`). No state.
- [`host-reader.ts`](./lib/host-reader.ts), [`modifiers.ts`](./lib/modifiers.ts) — see "Host state" above.
- [`css.ts`](./lib/css.ts) — the postcss read/write layer for embed `<style>` regions: mutates the live AST in place and re-stringifies only the touched region, so postcss's `raws` preserve untouched formatting.
- [`selectors.ts`](./lib/selectors.ts) — selector parsing/specificity/matching against the element tree (there's no real DOM to call `.matches()` on, so this reimplements matching, tree-aware, over a `TreeView`).
- [`types.ts`](./lib/types.ts) — shared data model (`ElementSnapshot`, `NativeModel`, `ParsedRule`/`ParsedDeclaration`, `BreakpointId`, etc).
- [`sections.ts`](./lib/sections.ts) — canonical property ordering/grouping for display; pure and render-only, never mutates the AST.
- [`element-tokens.ts`](./lib/element-tokens.ts) — turns a selected element's identity (tag, classes, data attrs) into pickable selector tokens for the header `ClassPicker`.
- [`popup-layer.ts`](./lib/popup-layer.ts) — tracks nested-popup ownership so a portalled child popover (e.g. a color picker opened from inside a shadow-layer editor) doesn't get treated as "outside" its parent popover and close it.
- [`panel-box.ts`](../../primitives/ui/panel-box.ts) — panel-bounds math for keeping right-anchored popovers from overflowing; written against the old host app's layout assumptions (`.app_body`), now `.style-panel-host` — see the file's comment before changing bounds logic.
- [`live-color.ts`](./lib/live-color.ts) — colour drag writes straight to the canvas (bypassing the resolved model, which is rebuilt from stylesheets and too slow to rebuild per pointer-move) while the field shows the drag's starting value until release.
- [`commit-in-place.ts`](./lib/commit-in-place.ts) — Enter commits a value without blurring the field, so arrow-key stepping still has focus afterward.
- [`number-step.ts`](./lib/number-step.ts) — shared arrow-key/scrub step sizes (plain/Shift/Alt) for every numeric field.
- [`css-code.ts`](./lib/css-code.ts) — a lightweight (non-CodeMirror) syntax-highlighted, caret-aware value field used where rendering hundreds of value cells at once rules out a real editor instance per field.
- [`css-properties.ts`](./lib/css-properties.ts) — filters `known-css-properties` down to actual element properties (drops at-rule descriptors and dead IE-isms).
- [`computed-style.ts`](./lib/computed-style.ts), [`computed-color.ts`](./lib/computed-color.ts) — fill in what a control shows when nothing in the project CSS declares the property (computed/inherited/UA-default values, and rendering `var()`/`color-mix()` swatches against the element they actually apply to rather than the panel's own DOM).
- [`gap-hover.ts`](./lib/gap-hover.ts) — highlights the actual gap strips on the canvas while a gap field is focused.
- [`hideable.ts`](./lib/hideable.ts), [`prop-read.ts`](./lib/prop-read.ts), [`insert-binding.ts`](./lib/insert-binding.ts) — small focused helpers described above / self-explanatory.

## `shared/`

Small helpers not specific to any one section: [`color.ts`](./shared/color.ts) (color parsing/conversion via a scratch canvas, avoiding a hardcoded named-color table), [`dom-safety.ts`](./shared/dom-safety.ts), [`storage.ts`](./shared/storage.ts), [`tool-prefs.ts`](./shared/tool-prefs.ts) (persisted panel prefs like last-used embed source).

## Relation to sibling directories

`style-panel` owns its class labels and breakpoint edits, and it consumes several siblings: `../tokens` supplies the design tokens surfaced through
`VariableConnect`'s variable picker; [`class/`](./class/README.md) owns the class labels, and `engine/class/classAttr.ts` writes a class onto a node because the page model imports that file; `../icons` supplies every icon used
throughout (imported everywhere as `../icons/index.ts`); `../shortcuts`
supplies the widget-local/global-shortcut distinction enforced
by the declaration lint (see CONTEXT.md) that this directory's popovers
follow; `../ui` supplies `Tooltip` (the one tooltip) and `SectionBlock` (the collapsible section chrome) and
sound feedback (`dragNote`/`hoverNote` in `ui/sound.js`) used by drag
interactions here.

## Gotchas worth knowing before editing

- The blue/orange property-label convention is load-bearing UI vocabulary:
  blue (`is-blue`, active `FieldLabel`) means the *currently picked selector*
  sets this property and it's editable/removable here; orange
  (`embed-editor_prop-orange`, `ProvenanceLabel`) means some other selector
  in the cascade sets it — clicking opens `ProvenanceList`, and editing the
  value adds the property to the picked selector (turning it blue). This is
  answering a different question from the canvas's magenta responsive
  indicator dot (CONTEXT.md is explicit about not conflating the two).
- `compileStyleModel` must stay pure and marker-block regeneration must
  stay whole-block replace — don't try to hand-patch inside the
  `atomcrafter:model` markers; anything in there is regenerated from the map
  every time.
- Several `keydown`/`pointerdown` listeners in `components/` (ColorPicker,
  FieldLabel, the shared Tooltip) are intentionally widget-local and
  carry `// widget-local:` comments — don't "fix" them by moving them into
  the shortcuts registry; see CONTEXT.md's Global shortcut / Widget-local
  entries.
