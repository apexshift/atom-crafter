# Pseudo layers: Navigator tree, selection, and the Style panel's one-pseudo view

**Wayfinder:** phase-1 / 1.5 (pseudo-element layers in the Navigator)  
**Audited commit:** `a141422` (`feature/pseudo-element-layers`)  
**Primary sources:** `electron-renderer/panels/manager-bodies/structure.tsx`, `electron-renderer/panels/StructurePanel.tsx`, `electron-renderer/git/branches.ts`, `electron-renderer/app/sessionTreeView.ts`, `electron-renderer/app/useSessionView.ts`, `electron-renderer/features/style-panel/class/liveClasses.ts`, `frame/pageModel.ts`, `frame/pageReports.ts`, `frame/nodeMeasures.ts`, `frame/pageQuery.ts`, `electron-renderer/canvas/canvasQuery.ts`, `electron-renderer/canvas/activeBreakpoint.ts`, `electron-renderer/panels/PreviewPane.tsx`, `electron-renderer/panels/CanvasView.tsx`, `electron-renderer/selection/useSelectionStore.ts`, `electron-renderer/canvas/canvasClick.ts`, `electron-renderer/canvas/useCanvasActionHandlers.ts`, `electron-renderer/panels/inspector-bodies/style.tsx`, `electron-renderer/panels/StylePanel.tsx`, `src/style-panel/useStyleStore.ts`, `src/style-panel/lib/embed-sources.ts`, `src/style-panel/lib/css.ts`, `src/style-panel/lib/selectors.ts`, `src/style-panel/lib/cascade.ts`, `src/style-panel/lib/resolved.ts`, `src/style-panel/useSelectorChoice.ts`, `src/style-panel/useEditTarget.ts`, `src/style-panel/useSelectorChips.ts`, `src/style-panel/SelectorPicker.tsx`, `src/style-panel/EmbedEditor.tsx`, `src/style-panel/lib/computed-style.ts`.

## Question

How does the Navigator build its tree, how does a click become the Style panel's active selector, and where do computed `::before` / `::after` boxes and project CSS rules surface — so a future spec can name the injection point rather than invent one?

## Navigator data model

The Navigator body does not build a tree. `StructureBody` (`electron-renderer/panels/manager-bodies/structure.tsx`) reads the open page from `usePageStore` and the selected id from `useSelectionStore`, then renders `StructurePanel` with the editor's `pageState`. A click calls `setSelectedId(id)`. A row hover calls `setHoverNodeId`.

`StructurePanel` (`electron-renderer/panels/StructurePanel.tsx`) draws `pageState.model.nodes` when the page is editable. The comment at the top of that component calls it the page structure tree: layout wrapper plus nested nodes (components, elements, text, comments). Each row is a page-model `Node` (`electron-renderer/page/pageModel.js`, imported by `StructurePanel`). The row is a `role="treeitem"` div with `data-node-id={node.id}`. Its label and icon come from `describeNode` in the same file: kind, tag or component name, and — for an element whose source label is only the tag — the first class the preview reported (`liveClassesById`). Selection is `selectedId === node.id`. The class `selected` and `aria-selected` use that comparison and nothing else.

Children under a row are not `node.children` directly. `rowChildren` (`electron-renderer/git/branches.ts`) returns the node's children, except a condition's then-branch is never a row: what is inside the then is drawn under the `if`, and the else keeps its own row. `rowHost` is where a drop on that row lands (the then, when there is one). `hidesChildRows` (`electron-renderer/drag/treeSelection.ts`) suppresses rows when an element or component's children are only text or simple expressions, because the Content field owns those. A comment sitting directly above an element or component is folded into that row as `name / comment` and gets no row of its own (`NodeList` in `StructurePanel.tsx`). Named slot children of a component render under slot dividers (`SlotDivider`); the divider is a `role="separator"`, not a tree item and not a node.

The tree is the parsed page model. It is not the live DOM of the preview iframe. The preview annotates rows that already exist:

| Annotation | Where it is stored | What the row does with it |
| --- | --- | --- |
| Rendered paths | `useCanvasStore.renderedPaths`, from `MSG.renderedNodes` | `emptyNodeIdsOf` (`electron-renderer/app/sessionTreeView.ts`) marks element, component, and map nodes that should draw an element and did not. The row shows a hide icon ("Renders nothing"). |
| Hidden / inert paths | `nodeStates`, from `MSG.nodeStates` | `stateIdsOf` maps those paths to node ids. The row shows display:none or pointer-events:none. |
| Classes per path | `nodeClasses`, from `MSG.nodeClasses` | `liveClassesById` (`electron-renderer/features/style-panel/class/liveClasses.ts`) labels a row when the source class is an expression. |

`useSessionView` (`electron-renderer/app/useSessionView.ts`) computes those three and `useEditorSession` passes them into the editor panel, which `StructureBody` forwards. Paths are index trails (`0.2.1`), optionally prefixed with the open component file (`src/x.astro|0.2.1`). `stateIdsOf` walks the model in the same index order and keeps an id only when the path hits a node. A path with no node is dropped.

There is no **pseudo layer** row. Nothing in `StructurePanel` mentions `::before` or `::after`.

The place a synthetic **pseudo layer** would be drawn is `TreeNode` in `StructurePanel.tsx`, in the block that mounts children (`showChildren && !nodeCollapsed`). That block renders either slot-grouped `NodeList`s or one `NodeList` of `rowChildren`. A `::before` row is the first child of that block and a `::after` row is the last, and neither is a `Node`. The gate cannot stay as it is: `showChildren` is false when the node has no model children, and when `hidesChildRows` is true. An element whose only generated boxes are pseudos would never open. `hasChildren` (the chevron) is `rowChildren(node).length > 0`, so the same node would stay a leaf. Arrow-key descent (`findWithParent` / the keydown effect) also walks `rowChildren` only.

The data for "this row's element generates a box" does not exist on the model or on the canvas reports. The nearest walk is `sendStates` (`frame/pageReports.ts`), which already calls `getComputedStyle` once per rendered path. A generation report would ride that walk, then map paths to node ids the way `stateIdsOf` does, and arrive on `StructurePanel` the way `hiddenNodeIds` does.

## DOM vs page model

A node with no page-model node does not get a Navigator row. The tree never walks the iframe.

Slotted content is a page-model node. The serializer cannot wrap it in comment markers, so the element carries its path as an attribute (`PATH_ATTR` in `frame/pageModel.ts`). `sendRendered` and `sendClasses` (`frame/pageReports.ts`) add those tagged elements to the rendered set and the class map because they have no marker region. In the Navigator they are ordinary children of the component, optionally under a slot divider. They are not synthetic.

Astro component children that are slot content are those same page-model children. The component's own rendered markup is not in the page model while the page is open. The component instance is one row (`kind === 'component'`). Double-click drills into the component file (`onOpenComponent`); it does not expand the instance's rendered internals.

A component instance's rendered root is identifiable on the preview, with a limit. Marker runs (`regions` / `runsOf` in `pageModel.ts`) are the sibling DOM nodes between the instance's start and end markers. `elementsForPath` and `firstElementFor` (`frame/nodeMeasures.ts`) read that run, skipping disconnected nodes and `<template>` markers, and also the elements that carry the path attribute. `firstElementFor` returns the first of those. That is the element `sendStates` measures.

It is not always one element. `paintOpened` (`pageReports.ts`) says the open-instance class goes on the elements the instance rendered at its top level, "which for a component with one root is that root; a component that renders two siblings marks both, because it has no single root." `elementsForPath` has a further fallback: when the run yields nothing (a component wrapping a fragment, or `display: contents`), it uses the first descendant whose path extends the instance path. `firstElementFor` does not use that fallback. `promoteInstanceTags` (`pageModel.ts`) climbs `{...rest}` paths to the element where the component file's rendering begins — `nsParent` returns null there, and the comment calls that "the root of a component instance" — but only for a page path that rode in on the spread, and it adds the path to that root rather than removing it from the inner element.

`rendersOwnElement` (`electron-renderer/features/style-panel/class/liveClasses.ts`) is the model's own rule for "this node put an element on the page." `Fragment` and `slot` return false. Their canvas path answers for whatever element sits between their markers, on purpose, and the navigator must not label that row with the inner element's class. A **pseudo layer** for a fragment's contents belongs on the node that actually generated the box, not on the fragment row.

So a **pseudo layer** can hang off the component instance's Navigator row — that row is the page node — without a second node id. Asking `getComputedStyle` which element is "the" root is settled only when the instance renders one top-level element. Two sibling roots, or a descendant standing in for a fragment, are cases the canvas already treats as not a single root.

Precedent for a row that is not a page-model node:

- The frontmatter row (`StructurePanel.tsx`) is a tree item with id `frontmatter`. Selecting it sets `selectedId` to that string. `useSessionView` then synthesises a frontmatter node for the inspector. That pattern puts a fake id in `selectedId`. A **pseudo layer** must not: `selectedId` stays the page node.
- The slot divider is synthetic UI with no id and no click-to-select.
- The then-branch is the opposite: a real node that is not drawn. `rowChildren` only changes which model nodes appear.

None of those is a synthetic child of an existing row that shares the parent's id.

## Computed style reading

Computed style for the selected element is read in the preview iframe, not in the app document.

`useComputedValue` (`src/style-panel/lib/computed-style.ts`) asks `queryCanvas(path, [], [], props)` for the selected node's canvas path (`host.pathOf(selectedId)`). `queryCanvas` (`electron-renderer/canvas/canvasQuery.ts`) posts `MSG.query` to the one window registered with `setCanvasFrame`. `answerQuery` (`frame/pageQuery.ts`) resolves the path with `elementsForPath` and calls `getComputedStyle(firstEl)` — one argument, the element. It returns `getPropertyValue` for each requested property. The same file's colour probe calls `getComputedStyle(probe)` on a throwaway span, and a document custom property is `getComputedStyle(document.documentElement)`. `sendStates` (`pageReports.ts`) calls `getComputedStyle(el)` for `display` and `pointerEvents` only.

No call site passes a pseudo-element argument. `::before` and `::after` are never queried. `content` is never read. The path can request them: `getComputedStyle(element, '::before')` and `getComputedStyle(element, '::after')` are the CSSOM read, and `content` other than `none` or `normal` is the signal that the box is generated. That second argument is not wired. `el.matches` in `answerQuery` is also the element, and `askableForm` (`embed-sources.ts`) strips `::before` / `::after` before asking, so a rule match does not observe the generated box either.

Which document that read hits depends on the canvas view (`electron-renderer/panels/PreviewPane.tsx`, `electron-renderer/canvas/activeBreakpoint.ts`):

- A project **active breakpoint** keeps the single design iframe (`src` ends in the design hash). Its width is the custom width, else the locked fill width, else the button width. Media queries in that document follow that width. `setCanvasFrame` registers that iframe. `MSG.renderedNodes`, `MSG.nodeStates`, and `MSG.query` are accepted only when `e.source` is that iframe's window.
- **Custom** is a breakpoint view-mode. The same iframe stays mounted and is laid out at the typed or dragged width. A computed read, and a generation report on that walk, would see the custom width. Style edits do not: `editingBreakpointFor` returns the base breakpoint while any view-mode is showing (`activeBreakpoint.ts`, and `getEditingBreakpoint` in `embed-sources.ts`). The **editing breakpoint** is the panel's write context. The document you would read for "is the box generated" is the custom-width iframe.
- **All** unmounts that iframe and mounts `CanvasView` (`electron-renderer/panels/CanvasView.tsx`): one design-hash iframe per project breakpoint, covered by `.canvas-frame-cover`, described as view-only. Those frames are not passed to `setCanvasFrame`. `PreviewPane`'s message listener ignores them. `registerFrame`'s effect depends on `url` and `refreshKey`, not on the **active breakpoint**, so switching to All does not clear the previously registered window and does not start a new report. `renderedPaths` stays at the last single-frame answer until the page model changes (`clearReports` runs on model change in `useSessionView`). That last answer is whatever breakpoint was showing before All, not the base breakpoint.

The settled rule "at the **editing breakpoint** while All is showing" has no document wired to the Navigator or to `queryCanvas`. The base-width frame inside `CanvasView` is the width that matches the **editing breakpoint**, and nothing asks it.

`forgetComputedStyles` runs on `MSG.canvasReady` (`PreviewPane.tsx`), so a reload drops cached computed values. It does not run because a pseudo box appeared or disappeared.

## Project stylesheet parsing

Project CSS is parsed in the style panel, from source, not from the live CSSOM.

`loadStyleDocs` (`src/style-panel/lib/embed-sources.ts`) reads each style source and `docForSource` parses it with `postcss.parse`. A stylesheet or an open-file `<style>` node is one region of raw CSS. A component file contributes only `<style is:global>` blocks; a scoped block is left unparsed so its rules are not offered for an element in another file. `rebuildRules` walks those regions through `collectRules` (`src/style-panel/lib/css.ts`). Each rule's selector list becomes `SelectorInfo` via `parseSelectorList` (`src/style-panel/lib/selectors.ts`), which records `pseudoElement` (`::before`, including the legacy single-colon form, normalized by `normalizePseudoElement`).

Matching to the selected element is `computeRuleModel` (`src/style-panel/lib/cascade.ts`) over `matchSelectorList`. The source matcher (`matchCompound`) checks tag, classes, attributes, and structural pseudos. It does not look at `pseudoElement`, so `.card::before` matches the element `.card` matches. Where the preview answers, that answer wins: `primeDomMatches` asks `el.matches` on the selector with pseudo-elements and state pseudos stripped (`askableForm`). A match is stored under the original text, so `.card::before` is recorded as matching when `.card` matches. The hit keeps `pseudoElement` on the selector. A rule whose matched selectors are only pseudo-element selectors is kind `pseudo-element`.

`resolveTarget` (`embed-sources.ts`) replaces the source snapshot with the canvas identity when the preview answers: tag, id, classes, attributes of the rendered element. A component instance's `<Section>` becomes the `<section class="section">` it rendered, and selector chips are built from that. The identity is `identityOf` in `pageQuery.ts`: the element, not a pseudo-element.

`.card::before` becomes a chip in `listMatchedSelectors` (`src/style-panel/lib/resolved.ts`). A splittable selector gets its own chip. `canonicalCompound` sets `splittable` for one compound that may carry a pseudo-element, and sets `simple` false when a pseudo-element is present, so `.card::before` is not collapsed into the `.card` token key. `selectorKey` for a non-simple selector is the normalized full text, so `.card` and `.card::before` are different chips. A bare `::before` or `*::before` is skipped so it does not appear on every element. Source order is kept as `order` so `:before` written before `:after` stays in that order when specificity ties (`useSelectorChips.ts` sorts by `order` before alphabetical text).

The one-pseudo view is already `resolveStyle` in the same file. It reads `canonicalCompound(activeSelector).pseudoElement` and drops every matched selector whose normalized pseudo-element differs. The comment states the behaviour: picking a `::before` chip shows only that box's styles; picking the element (no pseudo-element) hides `::before` and `::after`. `indexContexts` also skips selectors with a pseudo-element when choosing which token combo to auto-select, so a generated-box rule does not become the element's default chip.

## Style panel selector chips

`EmbedEditor` (`src/style-panel/EmbedEditor.tsx`) builds the panel. `useEditTarget` holds `selectedTokens` and `selectedSelectorText`. `useSelectorChoice` sets:

`activeSelector = selectedSelectorText ?? tokensToSelector(selectedTokens)`.

`selectedSelectorText` is set when a chip or the add field is chosen (`selectActiveSelector`, `addTypedSelector`). It is null when the pick is the token composition (the element's default class, else a data attribute, else the tag). `selectActiveSelector` also sets `stateKey` from `stateForSelector`, which reads pseudo-classes (`:hover`, `:focus`, `:active`) and not the pseudo-element.

`useSelectorChips` lists every styled selector for the element (`styledSelectorsFor` → `listMatchedSelectors`), dims ones that are not in the current context, and appends the active selector as a pending chip when it has no rule yet. `SelectorPicker` renders that list. Clicking a chip calls `onSelect` with the chip's `text`. Clicking the active chip calls `onDeselect`, which clears tokens and `selectedSelectorText`. The picker does not filter the well down to one pseudo. Filtering happens underneath, in `resolveStyle`, from whatever `activeSelector` is.

Changing the selected element calls `resetEditTarget` (`useEmbedScan.ts` when the element id changes): `selectedSelectorText` goes null, tokens clear, `stateKey` clears. The tokens effect then picks the new element's default. Re-clicking the same element does not change the id, so it does not reset the active selector.

There is no **pseudo-element scope** state. The pseudo in force is only whatever string is currently `activeSelector`.

To carry a scope of `before` or `after` with the selected page node, the string `resolveStyle` already reads has to change, in `useSelectorChoice`, not in `SelectorPicker`:

- While scope is `before` or `after` and the current selector (`selectedSelectorText` or the token selector) names no pseudo-element, the active selector is that selector plus `::before` or `::after`. `resolveStyle` then shows only that box. The chip well stays the list it already is. A pending chip for the appended selector appears only when that exact text is not already a matched chip (`useSelectorChips`).
- A chip or typed selector that names no pseudo keeps the scope, so the append happens again after `selectActiveSelector`. Today `selectActiveSelector` stores the chip text as the whole active selector, which would drop the scope.
- A chip or typed selector that names the other pseudo switches the scope. `canonicalCompound(text).pseudoElement` is `::before` or `::after` (`normalizePseudoElement`). The switch has to write the scope, not only the selector text, or the next token pick would append the old one.
- `selectTokens` and `deselect` clear `selectedSelectorText` and `stateKey`. Scope must survive those if the product keeps the layer when the selector carries no pseudo. `deselect` means "no selector picked, show cascade winners read-only" (`useSelectorChoice`). Appending a pseudo onto an empty pick is a product choice the current deselect does not make; the append belongs on a non-empty current selector.
- `resetEditTarget` on a new element id clears the picked selector. Scope for the new node starts at none unless the click that changed the id also set the scope (a **pseudo layer** row on a different node).

`stateKey` does not need to hold the pseudo-element. The comment on it says it follows pseudo-classes so native reads target a breakpoint and a state. `nativeStylingAvailable` is forever false (`embed-sources.ts`). The pseudo-element view is the active selector's `pseudoElement` inside `resolveStyle`.

## Navigator selection

`useSelectionStore` (`electron-renderer/selection/useSelectionStore.ts`) holds `selectedId` and nothing about a pseudo-element. `setSelectedId` replaces that id. Hover is a separate `hoverNodeId`. `revealTick` increments when a selection comes from the canvas so the navigator scrolls the row into view.

`TreeNode`'s click handler calls `onSelect(node.id)`, which is `setSelectedId`. It does not pass kind, path, or a pseudo. Hover calls `onHoverNode(node.id)`. The canvas highlights `hoverNodeId` by resolving it to a path (`PreviewPane.tsx`: navigator hover uses the node path and lights every instance). Outlines are those paths' element boxes (`rectsForPath` in `nodeMeasures.ts`: marker runs and tagged elements). Nothing measures a generated `::before` / `::after` box, and hit testing (`frame/hitTest.ts`) has no pseudo-element path. A **pseudo layer** row that hovers and selects the parent page-node id keeps the canvas outline and the hover ring on the element. That part is already what the stores do, as long as the row does not invent a new id.

The canvas click path is separate. The iframe posts `MSG.clickNode` with a path. `PreviewPane` calls `onSelectPath`. `onSelectPath` (`electron-renderer/canvas/useCanvasActionHandlers.ts`) runs `canvasClickAction` (`electron-renderer/canvas/canvasClick.ts`) and, for a node in the open file, `setSelectedId(node.id)` plus `setRevealTick`. `canvasClick` maps a path with no page node to the layout node, or closes the open component, or does nothing. It never selects a pseudo.

What reaches the Style panel: `StyleBody` (`electron-renderer/panels/inspector-bodies/style.tsx`) passes `selectedNode` (from `findNodeById` of `selectedId` in `useSessionView`) and `pathOf` (`canvasPathOf`). `StylePanel` (`electron-renderer/panels/StylePanel.tsx`) writes `useStyleStore` host data: `nodes`, `selectedId: node?.id`, `activeBreakpoint`, breakpoints, files, `renderedClasses`, and callbacks including `pathOf`. `useStyleStore` (`src/style-panel/useStyleStore.ts`) has no pseudo field. The panel's active selector is local React state in `useEditTarget`, reset when that `selectedId` changes, not a field of the selection store.

**Pseudo-element scope** has to live where both the Navigator and the Style panel can read it, on the selection, beside `selectedId`. The Navigator marks the pseudo row selected only when the scope matches that row, and marks the element row selected only when the scope is none. Comparing `selectedId === node.id` alone would mark the element row and the pseudo row together, because they share the id.

Clearing the scope cannot rely on `selectedId` changing:

- An element-row click calls `setSelectedId` with the id that is often already selected. Zustand's selector will not notify. The click handler has to clear the scope itself.
- A canvas click does the same: `setSelectedId(node.id)` even when the id is unchanged. `onSelectPath` / `reveal` has to clear the scope. A click `canvasClickAction` classifies as `nothing` must not.
- "The box disappeared" is a report the canvas does not send. When a generation report (the same path→id map as `stateIdsOf`) no longer contains the selected node for the active scope, the scope clears and `selectedId` stays. `emptyNodeIds` is the wrong signal: it means the element rendered nothing, not that a pseudo box went away. `forgetComputedStyles` does not carry a per-node generation bit.

## Gap summary

Settled behaviour, against this code:

- Rows appear only when the preview generates the box.
- Selecting a row sets **pseudo-element scope** on the existing page-node selection.
- The Style panel already has a one-pseudo view driven by the active selector. The feature drives that selector. It does not add a second chip system.
- The canvas does not outline or hit-test the generated box. Hover of the row highlights the parent element.
- When the box is no longer generated, the row disappears and the scope clears.

**Already there**

- The Navigator tree is the page model (`StructurePanel` over `pageState.model.nodes`), with canvas annotations for empty, hidden, inert, and live classes. Slot children and component instances are page-model rows. The preview is not a second tree.
- `TreeNode` is where children of a row are mounted, after `rowChildren` / slot grouping. That is the injection point for a synthetic first child `::before` and a last child `::after`.
- `sendStates` already walks every rendered path and calls `getComputedStyle` on `firstElementFor`. `stateIdsOf` already turns those paths into node ids the navigator receives. A generation bit belongs on that walk and that map.
- `queryCanvas` → `answerQuery` is the style panel's computed-style channel, on the single registered design iframe. It can take a pseudo-element argument. It does not today.
- A project **active breakpoint** and a custom width are that same iframe, at that width. Custom-width generation is a read of that document. The **editing breakpoint** while custom is showing is the base breakpoint, and that is the panel's write context, not the document's width.
- Stylesheet parse, selector match, and chips already understand `.card::before` as its own selector (`pseudoElement` on `SelectorInfo`, own chip, not merged with `.card`).
- `resolveStyle` already shows one pseudo-element view, taken from `canonicalCompound(activeSelector).pseudoElement`.
- Canvas outlines and hit tests are element boxes for a path. Leaving `selectedId` on the page node keeps the outline on the element. `hoverNodeId` of that same id highlights the element.

**Must be built**

- A generation report: `getComputedStyle(el, '::before')` and `getComputedStyle(el, '::after')`, and `content` other than `none` or `normal`. Map the paths to node ids and pass two sets into `StructurePanel` the way `hiddenNodeIds` is passed. Draw the synthetic rows in `TreeNode`'s child block even when `rowChildren` is empty or `hidesChildRows` is true, and count them in the chevron. Do not insert page-model nodes. Do not put `::before` in `selectedId`.
- **Pseudo-element scope** on `useSelectionStore`, beside `selectedId`: `before`, `after`, or none. The pseudo row's click sets the scope and leaves the id. The element row's click, `onSelectPath` when it selects the element, and the generation report losing that box clear the scope. Same-id clicks still have to clear it, because `setSelectedId` will not.
- Navigator selected styling that checks the scope, so only one of the element row and the pseudo row is `selected`.
- In `useSelectorChoice`, append `::before` / `::after` to the element's current selector while the scope is set and the selector names no pseudo; keep the scope across `selectActiveSelector`, `addTypedSelector`, and `selectTokens` when the new text has no pseudo; switch the scope when the text's `pseudoElement` is the other one. `resolveStyle` then does the rest. No new chip list.
- While All is showing, a read of the base-width frame (the **editing breakpoint**'s width). The registered iframe and the rendered-node listener do not see `CanvasView`'s frames, and the last single-frame report is the previous breakpoint.

**Where the code disagrees with the settled rule**

A component instance's rendered root is not always one element. `paintOpened` records two sibling roots as having no single root. `elementsForPath` may substitute the first descendant when the instance renders nothing of its own; `firstElementFor`, which is what the computed-style walk uses, does not. A **pseudo layer** can still hang off the component row (the page node). Which element to ask `getComputedStyle` about is unambiguous only for a single top-level rendered element. `Fragment` and `slot` do not own an element (`rendersOwnElement`); their path answers for the element inside them.

All does not currently show generation at the **editing breakpoint**. The document `queryCanvas` and the navigator's rendered-path reports use is the single design iframe, and All replaces that iframe with view-only frames that are not registered. Custom width does not have this gap: that iframe is the custom width, which is the document the settled rule asks to read.
