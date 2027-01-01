# Changelog

All notable changes to this project are documented in this file, newest first.

## [Unreleased]

### Added

- **Bulk Structure actions.** With several elements selected, Delete, Duplicate, Copy, Cut, Hide element, Hide on canvas, and Move apply to every selected element as one undo step. Duplicate still gives each copy a fresh element class and copies its rules. Rename label, Change tag, Convert to component, Insert, Open component, and Unlink are disabled, with a reason. Wrap of several siblings still puts them in one wrapper, selects that wrapper, and stays disabled when they are not siblings. A single selected element keeps every action enabled, subject to the rules that already disable it.
- **Wrap in Div and Unwrap.** Wrap in Div puts the selection in a new Div with its own element class and leaves wrapped classes alone. Unwrap removes the wrapper, its element class, and that class’s rules. Several selected siblings go in one wrapper; Wrap is disabled, with a reason, when they are not siblings. ⌘⌥G wraps while Structure has focus. Wrap in Div and Unwrap sit in the element menu’s structure group.
- **Move a Structure row with the keyboard.** ⌘⇧↑ and ⌘⇧↓ reorder the selection among its siblings and stop at the ends. ⌘⇧← lifts it out of its parent, placing it where the parent sits. ⌘⇧→ drops it into the previous sibling as its last child. Each move is one undo step. A nesting-forbidden move leaves the page unchanged and says why. The element menu’s Move row offers the same four moves as inline ← → ↑ ↓ buttons.
- **Structure arrow keys follow the drawn rows.** While Structure has focus, ↑/↓ move to the previous and next visible row, → opens a collapsed row or enters an open one, ← closes an open row or moves to its parent, and Home/End go to the ends. The walk includes slot lanes, component boxes, pseudo layers, and the layout header. ⌘-click toggles a row, ⇧-click and ⇧↑/⇧↓ select a range of drawn rows, and a canvas shift-click selects a range of elements rather than toggling. ⌥-click on a chevron expands or collapses everything inside. Typing a letter does not jump to a row. The canvas keeps its parent, child, and sibling arrow walk when Structure does not have focus.
- **Structure search and filter.** A search field above Frontmatter matches labels, tags, and classes, including the element class. Matches are outlined, ancestors are dimmed, and collapsed parents open. Filters are All, Elements, Components, Text, Hidden, Labelled, and Styled (Element class, Shared class, Inline style). Hidden is site hide or canvas hide, not CSS `display: none` at a breakpoint. Dragging is off while the field has a query. ⌘F focuses the field.
- **Structure style stripe.** Each Structure card has a 3px left stripe for where its look is set: green for the element class, blue for a shared class only, split when both, amber for an inline `style` (with Move to element class, one undo), and none when nothing is set. Tag rules do not count. Any breakpoint or state counts, and the stripe does not change with the editing breakpoint.
- **Hide on canvas and Show hidden.** Hide element writes `hidden` in one undo. Hide on canvas is session-only, keyed by node, and never written. Structure dims a site-hidden row with a clickable eye-off and a canvas-hidden row with a dashed eye. Show hidden on the canvas toolbar reveals site-hidden elements with a hatched overlay so they stay selectable. ⌘⇧H toggles hide while Structure has focus.
- **Layout header menu.** The layout row's menu offers Change layout (current ticked), Open layout file, Remove layout, and Expand or Collapse everything inside. Remove layout makes the page content the root, strips `slot`, and notices, as one undo. Changing layout keeps every child; undeclared slots land in the amber box with a notice. The Unlink control is gone from the layout row. A component box header keeps the full component menu. Adding a layout stays in the Layouts panel and the Settings layout picker.
- **Add child and Insert after.** The Structure element menu adds a Div at once, or opens Insert search locked to that row and position. The new node is the last child, or the next sibling, keeps `slot` when it should, and is selected with focus left in Structure.
- **Structure slots.** A layout, and a component with two or more slots, is a box that lists its slots in source order. A child whose slot the host does not declare sits in an amber box. Dropping on a slot moves the node and sets `slot` in one undo.
- **Element menu and Change tag.** Right-click and the row menu button open one menu headed by the tag and label. Change tag… and the tag chip open the same family list; a tag with no family stays outlined and disabled. Changing the tag keeps the element class and is one undo step.
- **Structure labels.** Double-click or F2 renames a Structure row in place. A new label is a JSX comment above the element and is not shipped. An existing HTML comment stays an HTML comment. Layer label is the first field in Settings and stays in sync with Structure. With no label, Structure, Undo, and the canvas selection tag use the tag or component plus the first shared class, skipping the element class.
- **Structure cards.** Structure paints an ordered row list as bordered cards: a tag or component chip, the first shared class, comments as labels, a root that stays open, and hover-only expand and menu controls. The element class is never shown.
- **Layer-upgrade canvas preview.** The upgrade dialog docks beside the live canvas with Before/After, outlines on elements whose computed style changed, and a list of those properties. Switching pages or unticking a file updates the preview. Cancel restores the canvas and writes nothing. If the canvas never reports, the list shows a visible failure.
- **Existing-project layer upgrade.** Opening a project whose `cssLayers` is unset shows a dismissible banner. Project settings offers the same upgrade. The checklist lists stylesheets, style blocks, and third-party CSS, all ticked. Applying wraps the chosen files as one undo step and records `cssLayers: 1`. Declining records `declined`. Dismissing the banner does not.
- **Move to a class.** The element chip offers Move to a class… instead of Rename. That command, and Move styles to a class… on the element's menu, copy the element's rules into `ac.shared` on a new or existing shared class, add that class, and leave the empty element class in place, as one undo step.
- **Broken element class.** A hand-broken class in the element stylesheet moves into `ac.shared` on the next committed style edit, as one undo step, with a notice, and the name is not repaired.
- **Copied element classes.** Duplicate, paste, and Unlink give every copied element a fresh element class, mint one for a copied element that had none, and copy that class's rules in `src/styles/elements.css` in the same undo step. The original class and its rules stay. Pasting onto another page keeps the styles, because those rules live in the one project stylesheet.
- **Layered new projects.** A new project's stylesheets start with
  `@layer ac.reset, ac.framework, ac.theme, ac.shared;`. `ac.reset` holds
  `[hidden] { display: none !important; }`. `ac.theme` is empty. The design
  system stylesheet, and a legacy framework stylesheet, import into
  `ac.framework`. Starter rules sit in `ac.shared`. Project meta records
  `cssLayers: 1`.
- **Canvas Interaction toggle.** Visual-mode toolbar control and `I` let the
  previewed page receive the pointer as a visitor would. Selection and hover
  rings hide while the selection stays. Escape turns it off. Followed links do
  not change the open page. Entering All turns it off.
- **Column guides.** Guides control on the canvas toolbar draws a column grid
  inside the design iframe. Count follows `--site-columns` when that value is a
  positive integer. Gutter, colour, and opacity edit from a settings sheet.
  Settings live in `.atomcrafter/column-guides.json`.
- **Pseudo layers.** Generated `::before` and `::after` boxes appear as
  Navigator children. Selecting one scopes the Style panel to that
  pseudo-element. A component instance gets a layer only when it renders one
  top-level element that generates the box.
- **Multi-select.** Shift+click adds or removes a page node. The last plain
  click stays the anchor. The Navigator highlights every selected row and the
  canvas outlines each path. More than one id replaces the Style editor with
  Multi-select mode: one class add, or one hide or show, for the whole list.
  Delete of the list is one undo step. Hide writes the `hidden` attribute.
  Escape clears the list when that key is not already leaving preview, a
  component, or code fullscreen.
- **verify-atomcrafter control CLI.** Agents can open the Electron window,
  drive a disposable site, and run Pages, Navigator, and Style recipes that
  prove user-visible changes.
- **Home button.** Closes the open project from the title bar.

### Changed

- **Structure slot chips.** Slot headers are one `Slot: name` chip. An empty slot shows muted `empty` beside the chip. Slot boxes have no border. Leaf children of a slot sit flush; a child with its own children keeps the tree indent. Host boxes, green selection, hover actions, and panel-only horizontal scroll stay as they are.
- **Structure Prototype E search, menus, tag picker, and labels.** The Structure search bar lines up with the cards, uses 5px corners and a 13px filter icon, and marks the active filter with green text and a right-hand tick. Search matches take a 1px neutral border and dim non-matches to 0.5. Dragging is off while a filter is on. Element and Layout menus keep dark-theme elevation, a red Delete hover, 400-weight items, 12px shortcuts, muted one-colour titles, visible 0.3 disabled Move tiles, Unlink only on components, and Convert only on elements. Change tag opens an inline picker under the row with `Change <tag> to…`, `a [Link]`, and `No related tag matches`. The Settings layer-label placeholder is `Name this layer in Structure`; inline rename is `Label` with no 16ch cap. Structure selection stays app green. Only the panel scrolls sideways.
- **Structure Prototype E boxes and slots.** Layout and component hosts share the green box chrome, with only the word Component in purple and the component name plain on the right. Slots sit flush in the 6px box padding and keep a single 24px `Slot / name` header. Layout, component, and slot boxes grow with their content. Only the Structure panel scrolls sideways (`overflow-x: auto`); child slots do not. Each undeclared slot is its own amber `not in layout` box.
- **Structure Prototype E tree geometry.** Cards sit on a 33px pitch with row-based drop zones (top 25% / middle 50% / bottom 25%), a 22px then +9px indent, gutter chevrons, one dashed guide from the root, and hover expand-all plus a vertical `⠇` menu. Chips, Frontmatter, and dark-theme contrast match Prototype E. The tree scrolls horizontally (`overflow-x: auto`) so cards keep a 180px floor instead of squeezing. Structure selection stays app green.
- **Structure panel polish.** Cards, search, chips, and menus match Prototype E spacing, density, and contrast in light and dark themes. Nested layout and slot boxes stay inside the panel so labels are not clipped. Structure selection stays app green.
- **Structure Prototype E chrome.** Element and layout menus are full-width
  borderless rows with group dividers, muted right-aligned shortcuts, and a
  `tag · label` header. Frontmatter is white on the blue bar, with the import
  count on the right. The Layout header keeps Layout on the left and the
  layout name on the right. Slot headers keep `Slot / name` on the left and
  the child count or `Empty, drop here` on the right. Tag chips are softly
  filled pills. Structure selection stays app green.
- **Element class on insert.** Inserting a box writes an element class in that
  insert's own undo step. Text, comments, expressions, loops, conditions,
  pseudo layers, and tags that do not render a box (`head`, `title`, `meta`,
  `link`, `base`, `script`, `style`, `template`, `slot`, `br`, `wbr`) get
  none. `html` and `body` get one. A component instance gets one only when
  the component destructures `class` or spreads the rest of its props. When
  it does not, the Style panel says so and offers Open component. Change tag
  keeps the class. Converting an element to a component that does not accept
  `class` removes the class and its rules from `src/styles/elements.css`,
  with a notice. Opening a page or selecting an element does not mint one.
- **Element class names.** A newly minted element class is `ace-` plus six
  random characters and two Luhn check characters, and it contains a digit.
  The app recognises one from the name alone. A hand-written name, and an
  `atom-` name the app already minted, is an ordinary shared class. Settings,
  Add a selector, copy, and delete follow that. Deleting an element removes
  that name's rules from `src/styles/elements.css` only.
- **Element class wins.** Styling an element's own class writes its rules,
  unlayered, to `src/styles/elements.css`. A shared-class edit, including its
  states, breakpoints, and nesting, is written inside `@layer ac.shared` on
  the chosen style surface. The element-class value beats a shared class for
  the same property, including that shared class's states and a scoped
  `<style>` block. A shared-class state row the element class hides says
  "Overridden by this element" and jumps to the element class in that state.
  CSS the app did not write stays unlayered.
- **Title bar and preview chrome.** Code and Terminal move onto the manager
  rail. Undo controls sit on the preview toolbar. Guides groups with
  Interaction. The Visual / Code toggle carries icons. Project name, page
  switcher, and route picker sit as one centered cluster.

### Fixed

- **Unwrap no longer prompts This file changed on disk.** Unwrap writes `src/styles/elements.css` behind the Style panel. That write now updates the open style doc, so the next save is not a conflict.
- **Layer-upgrade undo.** Undo and redo of apply or decline restore in-memory `cssLayers`, so the banner and Project settings match disk. Apply, undo, and redo cancel a pending page save and reload the open page or code window when those files changed. Project settings hides Upgrade styles to layers when the project is already layered.
- **Style save status.** The Style panel shows the save status. A repeated
  commit that changes nothing shows "Nothing to save."
- **Morph page-changed listener.** The preview bundle keeps the listener that
  reports page changes after navigation.
- **Empty style target.** The Style panel offers a stylesheet or a style block
  when the page has neither.

## [0.3.4] - 2026-11-12

### Added

- **Atom Design System starter.** Welcome’s Start split creates an entitled
  project: project meta, Design System settings, breakpoints, and layout CSS.
  The Design System panel stays hidden unless that meta grants it.
- **Open from GitHub.** The Open split still opens a local folder. Open from
  GitHub lists the signed-in account’s repositories, or a pasted `owner/repo`
  or GitHub URL, then clones into a chosen folder and opens it. A missing or
  signed-out GitHub CLI points at `gh auth login`.

### Changed

- **Framework is Design System.** The panel, commands, and on-disk names use
  Design System. Alt+D opens it; Data Sources moves to Alt+S. Opening a
  project moves legacy root Atom files into `.atomcrafter/`.
- **`@/` maps to `src`.** In-app scaffolds resolve `@/` inside the project
  through Vite and `tsconfig` paths.

## [0.3.3] - 2026-11-12

### Added

- **Bricks-style spacing grids with link modes.** Margin and padding use
  top / left+right / bottom fields with opposite-side and link-all toggles,
  a physical↔logical axis switch that migrates values (and clears leftover
  pair shorthands), and batched shorthand writes (`padding-inline`, box
  shorthand).
- **CSS Output accordion.** Read-only CodeMirror output for the current
  selection, after the category stack, collapsed by default.
- **Style section outside-in order.** Position before Layout so accordion
  order matches CSS write order.

### Changed

- **Light-mode tokens and control borders.** Primer-sourced light surfaces
  and a dedicated `--color-border-control` stroke so inset inputs and chrome
  meet WCAG 1.4.11 (≥3:1) without changing dark mode.
- **⌘Enter focuses the Style selector field.** Stays on Style and opens the
  selector add input instead of switching to Settings.
- **Settings tab without nested accordion.** Tag, class, style, and related
  fields render open on the Settings inspector tab.

## [0.3.2] - 2026-11-11

### Changed

- **PreviewPane breakpoint chrome vocabulary (#812).** Renamed leftover
  `device-*` CSS class hooks (`device-btns`, `device-indicator`, `device-divider`,
  `device-manage-btn`) to `breakpoint-*` so pane chrome matches the Phase E
  glossary; visual styling unchanged.

## [0.3.1] - 2026-11-11

### Fixed

- **Preview morph client 500 (#815).** Dev now Vite-bundles `morphClient` (same
  as production) so `virtual:atom-morph` no longer fails resolving a relative
  `canvasProtocol` import from the Astro project root.

## [0.3.0] - 2026-11-11

The headline of this release is **style/breakpoint honesty** and a clearer undo
story: Viewing·Editing chrome, Style Signals, and property-row responsive dots
make cascade ownership visible, while title-bar Undo/Redo and an Undo history
list name every recorded edit. Paste, spacing, and code-dock fixes land
alongside, plus the canvas↔app protocol rename (`avb` → `atom`) and a
proprietary licence under Apex Shift Ltd.

### Added

- **Title-bar Undo / Redo (#761).** Dedicated Undo and Redo controls in the
  editor title bar; Command Palette Undo/Redo stay wired to the same stack.
- **Undo history list (#762).** A title-bar history menu lists every recorded
  edit (newest first), names the element the way the Navigator does, and jumps
  the stack to that step. Dropdown picks collapse to one history row.
- **Style Signals (#800, #803).** Provenance and responsive ownership explained
  in plain-language cards from a title-header drop-down; inherited values show
  orange provenance on property rows.
- **Responsive dots on style properties (#801).** Magenta dots on property-row
  labels when a breakpoint owns a value that differs from the cascade you are
  viewing (alongside the existing breakpoint-button dots).
- **Viewing · Editing chrome (#796).** The preview toolbar shows which
  breakpoint you are viewing and which one receives style writes; paused
  breakpoints stay honest in the strip.
- **Model-first style writes (#794, #795).** Ordinary creates and live scrub go
  through a style-write façade with cancel-on-stale so scrubbing and creates
  stay aligned with the CSS model.
- **Box shorthand side editing (#763).** Padding, margin, and inset sides can
  be read and edited from CSS shorthands; writes prefer the shortest form.
- **Clip-path editor modal (#717).** The clip-path editor opens in a
  window-sized modal.

### Changed

- **Canvas protocol prefix `avb` → `atom` (#767).** The iframe↔app protocol
  (attributes, messages, events) and host bridge API are centralised under
  `shared/canvasProtocol` / `BridgeApi`. Old `avb` / `AvbBridge` spellings are
  banned from live code.
- **Preference keys → `atomcrafter.*` (#799).** Style-surface prefs migrate off
  legacy product-prefixed keys.
- **Licence.** Atom Crafter is proprietary software © Apex Shift Ltd and Aaron
  Smyth (`LICENSE`, `package.json` `UNLICENSED`).
- **Removed Integrations and Site Map panels (#766).** Data Sources and the
  Pages panel cover those jobs; leftover wiring is gone.
- **Breakpoint engine (#791–#793).** Breakpoint list is pass-explicit into
  media/cascade/model math; list writes validate fail-closed; model CSS
  recompiles when breakpoint media changes.
- **Style surface copy (#797).** User-facing style chrome language cleaned up;
  dead native write path retired.

### Fixed

- **Paste into headings and invalid wrappers (#759, #760, #772).** Paste onto a
  heading lands beside it; paste climbs out of ancestors that cannot hold the
  fragment; wrapper tags are judged by what they render. Paste + lost-binding
  strip is one undo step; no-op edits no longer pollute history.
- **Code dock after canvas edits (#757, #758).** Apply / undo / redo patch the
  canvas in place; the dock keeps its source current when the page changes
  under you.
- **Spacing side drags from `var()` (#777).** Side scrub seeds from a `var()`
  length or measured px instead of stalling.
- **Style panel host sync (#764).** Host data updates in `useLayoutEffect` so
  the panel does not render one frame behind.
- **VariableConnect empty picker / project cache (#798, #804).** Picker cache
  is scoped to `projectPath`; empty-state regressions after the style programme
  are fixed.
- **Folder delete accessibility (#765).** Folder delete control has an
  accessible name.
- **Canvas teardown races.** Motion watchers and remeasure settle timers no-op
  when the page document is gone.
- **Markdown `lineAt` recursion (#729).** Line lookup reads the line instead of
  calling itself.

## [0.2.9] - 2026-11-05

### Added

- **Canvas inline text editing (#659).** Double-click a heading, paragraph, span, link, button, list item or label on the canvas to edit its text in place. Enter (or clicking elsewhere) saves to the `.astro` source; Escape cancels. Text containing a `{dynamic expression}` is blocked with an "edit in source" tooltip (#660, #661).
- **Multi-line text (#662).** Shift+Enter inserts a line break, saved as `<br />`. The Settings content field now shows each `<br>` as a muted ↵ marker that deletes as one unit, so the tag is visible wherever the text is edited.
- **Edit-mode feedback (#663).** While editing, the preview toolbar shows "h1: editing — Enter to save · Esc to cancel" with the node's icon, the canvas label reads "h1: editing", and the node's outline turns orange (the complement of the blue selection ring), with WCAG AA text on the orange label. Editable text shows a text cursor on hover.

### Fixed

- **Inline-edit interactions.** Click to place the caret, drag to select and double-click a word all work inside the element being edited; clicking elsewhere on the canvas now saves the edit; and double-clicking text inside a layout or component drills into it again instead of doing nothing.

## [0.2.8] - 2026-11-04

### Fixed

- **Spurious blank line after each property in generated `interface Props` block (#625).** `renderDefinition` returned a string with an implicit leading `\n` (the per-property separator). The insert-into-existing-block path also had a `\n` already present in the source before `}`, producing a double newline — a blank line between every consecutive property. Removed the implicit leading `\n` from `renderDefinition` and made each of the four call sites explicit about their separator.

## [0.2.7] - 2026-11-03

### Fixed

- **Double-clicking a component in the Components or Layouts panel inserted it after the Layout wrapper, not inside it (#624).** `PalettePanel` and `LayoutsPanel` called `addComponent(name, null)`, bypassing `insertTargetFor` and always appending to the end of root nodes. Both `onInsert` callbacks now compute the insertion target via `insertTargetFor` — matching the behaviour of the Insert palette — so the selection context is respected and the new component lands inside the correct container.

## [0.2.6] - 2026-11-03

### Fixed

- **CMD+Enter (Focus Class Field) not invokable via Command Palette (#623).** The shortcut appeared in the CMD+/ keyboard shortcuts overlay but had no registered handler in `waveOneHandlers.ts`, so selecting it from the Command Palette (CMD+K) was a silent no-op. Registered the handler: checks `selectedId` for applicability, switches the inspector to Settings, and bumps `classFocus` — matching the existing keyboard handler.

## [0.2.5] - 2026-11-03

### Fixed

- **Data-attribute value not saved — bare attribute written instead (#620).** After committing a new attribute name in the Attributes panel, `AttrEditor` remounted with `isNew=false` but the value field (BindField/BindInput) received no auto-focus signal. Keystrokes typed immediately after pressing Enter went to the browser body rather than the value input, leaving the attribute bare. Threaded `autoFocus` through `BindField → BindInput` and pass `focusValue` from `AttrEditor`, so the value field grabs focus immediately after name commit.
- **Inline content edits not persisted for heading elements (h1–h6) (#621).** Typing into the Content field for a heading in the Settings panel was silently discarded. Same root cause as #622 — covered by that fix.
- **Anchor content and href value not persisted from Settings panel (#622).** Editing the content or `href` of an `<a>` element via the Settings panel had no visible effect. `RichContent.onChange` emits id-less `RichContentInputNode[]` from DOM parsing, but `asPageNode` in `App.tsx` required `typeof value.id === "string"` and silently dropped every node that lacked one. Removed the unnecessary id check; `setNodeInline` regenerates all node ids via `withIds()` anyway.

## [0.2.4] - 2026-11-03

### Fixed

- **Escape key still exited component edit context when focus had not yet moved to the dropdown listbox (#626).** The initial fix (`stopPropagation` on the listbox) covered the steady-state case but missed a timing gap: `openMenu()` defers the focus-move to the listbox via `requestAnimationFrame`, so if Escape is pressed immediately after opening, focus is still on the trigger `<button>` and the event bubbled unhandled to the global `backOutOfComponent` listener. Added an Escape case to `onButtonKeyDown` that intercepts and cancels the menu whenever the popup is open, closing the gap.

## [0.2.2] - 2026-11-03

### Fixed

- **Escape key exited component edit context instead of closing open dropdown (#626).** Pressing Escape while a `Select` popup was open (e.g. the link `target` picker) caused the global `backOutOfComponent` handler to fire, dropping the user back to the parent page and discarding any unsaved changes. The `Select` listbox popup focuses a `div[role="listbox"]` that is not covered by the `not-in-text-field` scope guard, so the event was reaching the global listener. Fixed by calling `stopPropagation()` in `Select`'s Escape handler to complete the widget-local handling contract.

## [0.2.1] - 2026-11-01

### Fixed

- **App failed to launch on first open.** The TypeScript compiler package was missing from the packaged app because it was listed as a dev dependency. Five Electron main-process modules use the TypeScript Compiler API at runtime to parse and edit Astro component frontmatter — moving `typescript` to `dependencies` and including it in the electron-builder bundle resolves the crash.

## [0.2.0] - 2026-10-31

The headline of this release is a full **Code editor mode** built on Monaco — a
second editing surface alongside the visual canvas, toggled with **⌘\\**. The
release also ships Astro Islands visualisation, CMS content authoring improvements,
two new manager panels, a Command Palette, and a broad WCAG AA accessibility pass.

### Added

- **Code editor mode (⌘\\).** Switch between Visual mode and the new Monaco-based
  code editor at any time. Entering Code mode always opens the current Visual canvas
  page as the active tab; leaving with unsaved changes prompts you to apply or discard
  them (apply-on-exit).
- **File tree.** Scoped to project content by default with an "All files" toggle.
  Create, rename, and delete files and folders from the toolbar. The tree is resizable
  via a drag handle and scrolls horizontally for deep paths. Indent guides and
  expand/collapse-all toggle included.
- **Code editor tabs and session state.** Open buffers persist across app restarts;
  the file list and active tab are restored on re-entry. **⌘S** saves the active
  buffer to disk.
- **Astro frontmatter syntax highlighting.** `.astro` files render dedicated
  frontmatter highlighting in the Monaco editor.
- **Cmd+click import navigation.** Jump to any imported file by Cmd+clicking its
  path — ES imports, CSS `@import`, Sass `@use`, CommonJS `require`, and tsconfig
  path aliases (`@/…`) are all resolved.
- **Problems panel (⌘⇧M).** Lists all Monaco diagnostics for the active file. HTML
  and `.astro` files are also checked for unclosed or mismatched tags.
- **Astro Islands & Slots visualisation.** The visual canvas now identifies and
  annotates client directive islands (`client:load`, `client:idle`, etc.) and named
  slots, keeping the visual structure accurate for component-heavy pages.
- **Command Palette (⌘K).** A searchable list of every registered command, built on
  the new CommandRegistry.
- **Integrations panel.** Browse and manage Astro integrations configured in
  `astro.config.mjs`.
- **Site Map panel.** A top-level view of every page and route in the project.
- **CMS: create and delete entries.** The CMS panel now supports creating new entries
  in glob collections and deleting existing ones, with an undo step registered for
  each operation.
- **Component dependency graph (dev builds).** A force-directed SVG view of the
  module-import graph for `electron-renderer/` and `electron-main/`, with layer violations highlighted.
  Available in the Developer menu in dev builds.
- **Registry Browser (dev builds).** A dev-only window for browsing all registered
  StyleSections, PanelViews, and Commands. Available in the Developer menu.

### Changed

- **Code editor mode toggle label** changed from "IDE" to "Code" in the mode toggle
  UI to better reflect its purpose.
- **Release script** now promotes the `[Unreleased]` section of `CHANGELOG.md` to a
  versioned heading automatically as part of the release commit, and refuses to
  release if the section is empty.

### Fixed

- Untracked folders no longer duplicate in the file tree when changes are detected.
- Code editor session correctly reopens the canvas page when the stored session has
  no tabs.
- CMS content entry IDs are now stable; focus reliably lands on the new entry after
  creation.

### Accessibility

- WCAG AA audit and fixes across style panel surfaces, manager panels (CMS, Assets,
  Pages, History, Variables, Framework), and app chrome (Structure, Props, canvas
  overlays, code dock, terminal, welcome screen, modals).

## [0.1.27] - 2026-10-06

### Added

- **Code dock: Cmd+click import navigation.** Cmd+clicking any local import path in
  the code dock jumps directly to that file. Hovering while holding Cmd underlines
  the path to signal it is clickable.
- **Code dock: single-editor with staged apply (#461).** The dock now shows one
  editor at a time with an explicit Apply button, replacing the multi-pane layout.
  Changes stage locally and are written to disk on apply.
- **Code dock: edit-target chip.** The current file's name is shown inline in the
  dock bar so you always know which file you are editing.

### Fixed

- Astro files in the code dock now render correct mixed-language highlighting,
  distinguishing the TypeScript frontmatter from the HTML template.
- Unsigned Mac builds now show a clear explanation dialog instead of a cryptic
  Squirrel code-signature error when checking for updates.

## [0.1.26] - 2026-10-01

### Added

- **UI tours — coach marks and guided walkthroughs.** An in-app tour system with
  coach mark cards, a gradient highlight ring, and auto-opening panels guides users
  through key features. The Tours menu (compass icon) launches or continues a tour.

### Fixed

- Props panel host fields are now extracted into a dedicated component, keeping
  always-mounted views hook-safe and preventing hook order violations.
- Panel compound component overhauled to production quality — more robust layout,
  consistent sizing, and correct scroll behaviour across panel variants.

## [0.1.25] - 2026-10-01

### Added

- **UI tours — coach marks and guided walkthroughs.** An in-app tour system with
  coach mark cards, a gradient highlight ring, and auto-opening panels guides users
  through key features. The Tours menu (compass icon) launches or continues a tour.

## [0.1.24] - 2026-09-30

The largest single stretch of work in the project's history: the entire
codebase moved from JavaScript to TypeScript, the design system was rebuilt
on a token architecture, and the app was rebranded from Stacki to
AtomCrafter. Also includes a complete overhaul of the release pipeline and
several packaging fixes.

### Added

- **Component Props chrome and type catalogue legend (#399).** The left-rail
  schema surface is titled **Component Props** (panel heading, rail tooltip /
  shortcut label and description) for both components and layouts. When the
  prop list is visible, a legend of the full curated type catalogue sits
  between the list and the “Select a prop…” prompt.
- **Prop schema override, restricted, and advanced degrade paths (#396).** Per-prop
  editable / override / restricted modes drive list and draft affordances:
  restricted props open read-only settings with reason copy; inherited override
  props keep non-name fields editable while blocking rename/delete; advanced
  contracts disable add/reorder with source-oriented titles without dead-clicking
  rows. Empty, loading, and load-error chrome align with the parity checklist.
- **Prop schema type catalogue, braces toggle, and Options (#394).** Prop Schema’s
  type field is a searchable curated catalogue with a braces toggle into a free
  type expression (custom types open in expression mode). Literal-union props
  get an Options list (add/edit/remove/reorder; last option kept; renaming the
  current default updates it; option reorder on an existing prop persists
  without waiting on Save).
- **Prop Schema left-rail gate (#393).** While a component or layout definition
  is open, a Prop Schema tab appears in its own group between Navigator and
  Layouts (`K` / `togglePropSchemaPanel`, stands down while typing). Drill-in
  auto-opens it; leaving the definition restores the prior left tab. Right
  Settings is instance props + Content only — the Props | Content toggle is
  gone — and nested selection while drilled in shows a `definition › instance`
  trail with an Open schema CTA.
- **TypeScript conversion, end to end.** Every renderer and main-process
  source file was converted from `.js`/`.jsx` to `.ts`/`.tsx`, in dependency
  order, with a typecheck/lint gate added first so each conversion PR had to
  land clean: renderer leaf utilities and UI primitives, all `electron-renderer/panels`,
  `App.jsx`/`main.jsx` (renderer program locked), `electron-main/content`,
  `electron-main/formats`, `electron-main/git`, remaining top-level `electron-main/*.js`
  files, `electron-main/dev`/`project`/`terminal`, `main.js` (Electron now runs
  from the compiled `dist` emit), `electron-main/preload.js` (preload program
  locked), and `electron-main/morphClient.js` (converted as its own browser
  ES-module program). Test helpers and remaining `test/*` escape hatches
  (`@ts-nocheck`) were converted last, and every locked program's ratchet was
  lowered to zero outstanding suppressions.
- A shared IPC contract inventory: request/response payload types are
  extracted into one place and re-used by both the main-process handlers and
  the preload bridge, replacing hand-matched shapes on either side.
- **Shortcut registry rework.** All keyboard shortcuts moved from scattered
  key listeners into a single registry with declared scopes: a matcher seam
  that resolves collisions, Escape precedence by ARIA role, a focus-context
  predicate, and a lint scanner that fails closed on anything it can't
  classify. Backed by ADRs (`docs/adr/0001`–`0007`) and a `CONTEXT.md`
  glossary for the domain. A Shortcuts panel and Help-menu entry list every
  bound command, with an accelerator formatter and keycap chips; canvas keys
  are relayed through the matcher rather than handled ad hoc.
- **Code dock**: a workspace for editing a component's frontmatter, CSS, JS,
  and HTML as live, bound panes, with drill-in chrome, pane restore, vertical
  accordion fullscreen, and Tab-to-indent in the shared editor. Edits apply
  live and invalidate the affected style/script modules in the preview.
- **Framework panel** (a project-wide design system editor): Colours,
  Typography, and Spacing tabs backed by a schema and CSS generator, with a
  live preview, multiple typography scales, colour ramps (shades, tints,
  transparent variants) with copy-variable affordances, and Preferences-first
  tab layout with action toasts.
- **Breakpoint system rebuilt as project-owned data**: a shared breakpoint
  list with storage and Bricks-matched defaults, a breakpoint manager popover
  (add/rename/reorder/icon), a responsive-control indicator on style-panel
  fields showing which breakpoint owns a value, W/H/% numeric fields on the
  preview toolbar, a width-lock toggle, and auto-fit zoom for over-wide
  frames.
- **Design token system**: a three-tier CSS custom-property stack (primitive
  → semantic → component) replacing the old flat `styles.css` `:root` block.
  Primitive colour palette, semantic role tokens with a light-mode override,
  and component tokens for the shell, style panel, content panels, UI
  primitives, and code dock, each migrated consumer by consumer. A
  repo-wide token-lint sweep test and a standalone token linter
  (`lintTokens`) catch raw values that should be tokens. A `tokens:docs`
  script generates `docs/theme-api/` from the token set.
- **ComponentPropertiesPanel**: a dedicated panel for editing a component's
  declared props, with its own IPC handlers, project-wide prop renaming
  (updates every call site), and a Props | Content toggle in the Settings
  tab. Preceded by a UI-design and merge-conflict-UX prototype pass.
- Merge conflict resolution modal, and a `SwitchBranchModal` for switching
  branches with uncommitted changes instead of failing silently.
- Rewritten GitHub publish flow in TypeScript (`PublishModal`).
- Components panel: New Component button, "Convert to component" from the
  navigator context menu (with rename), a delete button on component rows,
  unlinking a component/layout back into inline markup, and a hover preview
  that renders a 1440×810 viewport beside the row with room for it.
- CI: the test suite gates `main` and pull requests (docs-only changes pass
  through untested), sharded so jsdom-dependent suites don't tax node-only
  tests; the release workflow installs with `pnpm` instead of `npm ci`; a git
  identity is provisioned for the starter project's first commit in CI.
- Tooltips (via a shared `Tooltip` primitive) and shortcut hints across the
  left rail, breakpoint buttons, dock/breadcrumb buttons, and preview
  controls, with a modal-detection audit for overlay ARIA roles.

### Changed

- **Domain extraction and IPC seam.** The former monolithic `main.js` was
  split into typed domains — Git, Assets, Pages, Styles, Content, Project (on
  disk and watched), Dev server, and Terminal — each behind a typed IPC seam
  (`ipc.*`) with wrappers and fakes, replacing untyped `window.avb` calls.
  Every renderer surface (pages/components, git/preview, CMS/content,
  CSS/variables, dev-server/terminal, assets, welcome/shell) was migrated
  onto the seam, and a static-analysis test now enforces that nothing
  outside the seam touches `window.avb` directly.
- Source layout reorganized into domain folders: `electron-main/content`,
  `electron-main/git`, `electron-renderer/class`, `electron-renderer/asset`, `electron-renderer/page`, `electron-renderer/code-dock`,
  `electron-renderer/schema`.
- Test suite ported from a custom runner (and private JSDOM setup) to
  Vitest, file by file: pure-logic tests, all DOM/UI tests, style-panel and
  panel-section tests, binding/outline/history-panel tests, filesystem/git/
  Astro integration tests, and the `.astro` parser's round-trip corpus.
- Page-model state management rebuilt on Mutative: mutation producers
  replace hand-written immutable updates, with a DEV-mode freeze to catch
  accidental direct mutation; page-model history is held by reference rather
  than copied per undo step.
- UI visually flattened: box-shadow elevation removed app-wide, all UI
  colours routed through the token system, default light/dark palettes
  aligned to VSCode 2026, and several WCAG AA contrast fixes (secondary/
  tertiary text, code syntax highlighting in light mode, boolean-segment
  active state).
- Repo identity rebranded from Stacki to **AtomCrafter** (`apexshift/atom-crafter`).

### Fixed

- Bare boolean attribute props (e.g. `disabled`) now read as "on" rather than
  unset.
- Layout no longer jumps when the right panel finishes loading after page
  state.
- Hardcoded hex colours in the code dock's syntax highlighter replaced with
  semantic tokens.
- Numerous smaller UI fixes accumulated alongside the token migration
  (segmented-control active indicator visibility, lowercase hex in new
  token additions, and others).

### Infrastructure

- **Release pipeline rebuilt end to end.** A `pnpm release [patch|minor|major|x.y.z]`
  script handles version bump, commit, tag, and push in one step, with guards
  that refuse to run on a dirty tree, wrong branch, or behind `origin/main`.
  The CI workflow now pre-creates a single shared draft release before both
  platform jobs start, eliminating a race condition where Mac and Windows each
  created their own draft and the publish job only ever saw one platform's
  assets.
- **Mac builds no longer require an Apple Developer account.** The CI workflow
  auto-detects whether signing secrets are present: if `MAC_CSC_LINK` and
  `MAC_CSC_KEY_PASSWORD` are set it produces a signed and notarized build;
  otherwise it falls back to an unsigned DMG with a one-time Gatekeeper
  prompt on first launch. No workflow change needed when a certificate is
  added — setting the secrets is enough.
- **`@astrojs/compiler` bundled correctly in packaged app.** The package was
  in `devDependencies` and excluded by electron-builder. Moving it to
  `dependencies` alone wasn't sufficient because pnpm's lockfile still
  classified it as dev; a `pnpm install` to regenerate the lockfile was also
  required. The package is also listed explicitly in electron-builder's
  `files` array and `asarUnpack` so the WASM file it loads via `readFileSync`
  is accessible from the real filesystem rather than inside the asar archive.
- **Auto-updater no longer shows an error dialog for bare 404 responses.**
  The expected-error guard previously required both `"404"` and `".yml"` in
  the error message; a 404 on a releases repo with no published releases yet
  produces `HttpError: 404` with no `.yml`, which slipped through to the
  user-facing dialog. Widened to treat any 404 as a silent no-op.

## [0.1.23] - 2026-08-26

- A prop's type is now read correctly when a member ends in a semicolon
  (TypeScript's own separator for object-shaped types), fixing list controls
  that silently fell back to a raw JSON box.
- Hit-testing now honors an element's actual line box: hovering the gap
  above an animated heading no longer highlights the wrong element.
- Selecting a node scrolls the canvas horizontally as well as vertically, so
  content that has scrolled off to the side is brought back into view.

## [0.1.22] - 2026-08-25

- Canvas scroll performance fixed: a scroll event handler was re-walking the
  entire marked page on every scroll frame (the same expensive check meant
  only for real DOM changes), cutting a ten-frame scroll from ~7.4s to ~0.4s
  on a large page.
- Pressing on the canvas now only selects; it no longer causes the frame to
  auto-scroll sideways when the pointer lands on a focusable element inside
  a slider or carousel.
- Fixed a packaged-app-only bug where selecting anything on the canvas did
  nothing: the parser's own dependency (`htmlText`) wasn't unpacked from
  `app.asar` alongside it. The asar-unpack check now walks the parser's full
  require closure instead of unpacking one file at a time.

## [0.1.21] - 2026-08-25

- Switching a variant that introduces a new script (e.g. a slider or
  marquee) now patches the preview and runs the new script, instead of
  falling back to a full reload.
- Fragments (`<Fragment>`) are no longer mislabeled as the element rendered
  inside them in the navigator.
- Hover performance fixed: hovering no longer re-walks the whole page to
  answer questions only a DOM mutation should trigger.
- Parser fix: an apostrophe inside text is no longer mistaken for the start
  of a string, which had been causing some pages to report a false
  "unclosed expression" and fall back to the code editor.

## [0.1.20] - 2026-08-25

- The preview no longer double-renders on every keystroke or edit; the
  server is now probed only rarely while healthy, and probed aggressively
  only once something looks broken.
- Colour swatches for `color-mix()` and other computed values now resolve
  and paint the real colour instead of showing a transparency checkerboard.

## [0.1.19] - 2026-08-24

- The preview now updates from the app's own file watcher, not only from the
  dev server's HMR socket — fixing edits made outside the app (in an
  external editor, by a script, or after a checkout) failing to show until
  manually refreshed.

## [0.1.18] - 2026-08-24

- Component instance paths are now written onto whatever element the
  instance's markup actually begins at, fixing outlines, hit-testing, and
  selection for components that spread props onto an inner element with no
  attribute of their own to carry a marker.
- Added a way to close a project (File > Close Project, ⇧⌘W) without quitting
  the app — previously the only way back to the welcome screen was quitting
  and relaunching.
- Fixed name/path promotion incorrectly climbing onto a page's own root
  elements (e.g. `<body>`) when a page had no components on it at all,
  making a whole page measure as a single node.

## [0.1.17] - 2026-08-24

- The homepage (`index.astro`) now sorts above its sibling folders in the
  Pages panel instead of underneath them.
- The `.astro` parser no longer misreads the word "section" (or similar tag
  names) inside `<script>`, `<style>`, or HTML comments as real markup,
  which had been forcing otherwise-valid pages into the code fallback.

## [0.1.16] - 2026-08-24

- Outlines now track elements animated by CSS (e.g. a marquee) instead of
  freezing at the position they were measured at when selected.
- Deleting an element now also removes the frontmatter code that only
  existed to feed it (unused `const`s, dead imports), reported via a toast;
  copying an element into another page now brings its supporting frontmatter
  code with it, rewriting relative import paths as needed.

## [0.1.15] - 2026-08-23

The biggest single version bump in the 0.1.x series — roughly thirty
commits, including a merge of a long-lived `develop` branch.

- Nested component folders (`Form/Fields/Advanced`) are grouped and sorted
  by path in the palette, and searching now matches whole words across name
  and folder for both the palette and insert search, instead of doing a
  flat substring match.
- Assets can be deleted from their tile (moved to the system trash, with a
  confirmation), via a `⋯` menu.
- The preview now treats any change under `src/` as cause to re-check the
  dev server, fixing stale error screens after fixing a broken `.ts`, `.js`,
  or `.json` dependency.
- Style-module (component `<style>`) loading is now handled separately from
  script loading during a patch, so switching a variant no longer forces a
  full reload just because the set of rendered styled components changed.
- Undo/redo now covers edits made in the variables panel (typing a value,
  adding a variable, dragging a group) that previously wrote straight to
  disk with no history entry, and works without a page open (variables
  panel, assets panel, CMS).
- List-typed props (arrays of strings/numbers/objects) now edit as an actual
  reorderable list UI (drag to reorder, click to edit, delete, add), instead
  of a raw code field; array literal props typed directly are now written as
  a JS expression rather than a quoted string.
- Component instance naming was corrected in three related situations:
  components whose root is a conditional, components rendered into another
  component's slot, and components addressed only by an attribute tag —
  each now marks the correct element as the instance root instead of losing
  outline/click targeting or double-counting.
- Fixed a class-matching regression that could cause the live-patch
  algorithm to line up the wrong DOM nodes (and fall back to a full reload)
  when client-side script added classes like `is-active` to tabs/accordions.
- Serializer idempotence fix: saving certain hand-authored markup twice in a
  row no longer produces a different result the second time (boundary
  whitespace around inline text was being written twice).
- Merged in a long-diverged `develop` branch: the embedded terminal (⌘J,
  node-pty + xterm), drag-to-scrub on numeric fields app-wide via the shared
  `LiveInput`, and the parser groundwork behind ⇧⌘C (copy selection as
  `file:line`).
- Also: branch-aware prop value lists (a union branch only offers the
  variants it actually allows), wrap/unwrap a selection in a tag, and
  improved contrast for folded comments on selected rows.

## [0.1.14] - 2026-08-21

- The Components panel can now create new components directly, and
  double-clicking to insert now lands the new element where you clicked
  rather than always appending it.

## [0.1.13] - 2026-08-19

- A layer (element) can be hidden/disabled without removing it from the
  page, and CSS transforms got their own dedicated settings controls.

## [0.1.12] - 2026-08-18

- Added a project history panel (recent commits), and git no longer forces
  you to commit before switching branches.

## [0.1.11] - 2026-08-18

- Fixed Shift/Option modifier detection at the canvas (they were being
  read as pressed when they weren't).
- Spacing-box drag now works from the number field as well as the band,
  supports Shift (all sides) and Option (opposite side) read live as
  pressed, and hovering a side previews the padding/margin it controls
  directly on the page.
- The navigator now shows the contents of an `if` with no `else` branch
  directly, instead of an unreachable "then" row.
- Typing a class now actually reaches the element, including ones that
  declare their classes via `class:list`.
- Also: git branch switching/creation from the branch chip, routes served by
  an integration with no file in the project, computed colours in the style
  panel.
- The Welcome screen can scaffold a new project starting from a Lumos
  starter template.

## [0.1.10] - 2026-08-16

- Timing-function (easing) variables now render as a visual curve in the
  variables panel instead of raw text.
- A loop's Data field shows a chip you can follow to the list it points at.

## [0.1.9] - 2026-08-16

- Opening a layout now highlights the whole page it wraps.
- Any prop that can hold a JS expression gets a `{}` toggle to switch
  between a literal value and code.
- Inline text runs keep authored whitespace and become individually
  selectable/clickable.
- CMS entry bodies edit as markdown rather than raw text.
- A loop's source array edits as the expression it is, rather than opaque
  text.
- Divider/section notes display using their label.
- `{/* ... */}` JSX comments are recognized as comments instead of stray
  code.
- Bound code props show as a visible binding rather than an opaque
  expression.
- The variables panel reads variables straight out of the project's
  existing stylesheets instead of a separate store.
- Switching git branches no longer requires committing first.
- Props, content, and loops can be bound to visible data sources.
- Fixed a serializer round-trip bug so an untouched file is written back
  byte-identical to how it was read.
- Also fixes mojibake in the app's package description (em dashes had been
  saved as escaped surrogate pairs).

## [0.1.8] - 2026-08-15

A preview that patches instead of reloading.

- The live preview now diffs the rendered page against itself and patches
  the DOM in place for most edits, instead of reloading the iframe —
  eliminating the reload flicker and preserving scroll position, open
  dropdowns, and running animations for typical edits.
- Only actually-changed CSS is reapplied; unchanged stylesheets are left
  alone.
- `trailingSlash` is honored when resolving preview URLs, and pages are no
  longer silently reformatted on every save.
- Fixed patch-target matching so unkeyed siblings line up correctly and
  patched markup is left free of internal markers.
- The app's own generated config can no longer break a project's preview.
- Elements inside `<noscript>` are no longer treated as visible/selectable
  markup.
- A class is now treated purely as a styling attribute, not as part of an
  element's identity for patch matching.
- Fixed the canvas reading its own injected path attribute as if it were
  page content.
- Reparenting a node clears its now-stale slot, and spacing values entered
  in the editor are spread correctly.

## [0.1.7] - 2026-08-13

Loops without parens, smarter prop fields, and a canvas that stops growing.

- `.map((x) => <Tag/>)` — an arrow body with no wrapping parens — is now
  recognized as a loop (previously only `=> (` and `=> {` were), and is
  written back in the same shape it was authored in.
- Fixed multi-breakpoint preview frames growing without end, caused by the
  stylesheet copier mishandling a CSS-nesting rule and leaking a
  self-referential `min-height` into the frame's own sizing.
- Props panel: width/height placeholders now derive from an asset's own
  aspect ratio; props an asset source makes irrelevant (SVG dimensions, a
  `public/` path) are hidden rather than just disabled; two-option enums
  render as a True/False switch; numeric literal unions render as dropdowns;
  numeric fields enforce declared range/step/sign; switching a discriminated
  union clears and restores props the other variants don't take.
- Tag is now the first field in every component/element's Settings, and
  typing a capitalized tag converts an element into that component
  (pruning the import if it becomes unused).
- Empty components get a Content field, and can mix text with child
  elements.
- Navigator: non-rendering nodes get a "hidden" icon, labels/badges show
  live class names, and deleting a node now selects a sensible neighbor
  (next sibling, then previous, then parent).
- Pages panel: `index` now sorts first within its folder, folders starting
  with a digit sort last.
- Parser: multi-line type members, cross-file type imports, and aliased
  unions now resolve correctly for prop typing; import pruning now also
  covers `astro:assets` and frontmatter-only references.

## [0.1.6] - 2026-08-12

Markdown pages, dynamic routes, `astro:assets`, and a rebuilt props panel.

- `.md`/`.mdx` files are now editable as pages, parsed into the same node
  model and serialized back byte-identical when untouched.
- Dynamic routes (`[slug].astro`) resolve real paths so a parameterized page
  can be previewed instead of 404ing.
- `<Image>`/`<Picture>` from `astro:assets` are available in the insert
  palette; the Assets panel now covers media under `src/` as well as
  `public/`.
- Props panel rebuilt: placeholders show fallback values, union-aware
  gating hides/clears props a chosen variant forbids, declared prop order
  (including `never` members) is preserved, booleans/numbers get dedicated
  controls, and array props edit as JS; pasting a string of attributes
  splits it into separate props.
- Canvas clicks resolve by hit-testing the cursor (fixing pointer-capturing
  carousels/sliders swallowing selection), and zero-height elements can now
  be hovered/clicked.
- Serializer: `{...rest}` now survives a round trip, conditional branches
  wrap in `<Fragment>` (fixing a compiler error on adjacent-sibling
  conditionals), and apostrophes inside JSX comments no longer break
  parsing.
- Style panel: popovers stay inside the panel bounds, and the selector
  header shows the element's real tag/classes.

## [0.1.5] - 2026-08-03

- Canvas clicks and hovers now resolve by hit-testing the actual cursor
  position instead of trusting the DOM event target, fixing selection
  inside elements that call `setPointerCapture` (drag carousels, sliders).
- In-progress work landed on the preview pane, embed editor, code window,
  and app wiring.

## [0.1.4] - 2026-08-03

- Outlines now render correctly inside `<Fragment set:html>` chunks and
  Astro islands (`display: contents`), instead of falling back to
  outlining the whole fragment.
- Structural CSS selectors (`:first-child`, `:nth-child()`, etc.) are now
  decided from the real tree rather than guessed optimistically where
  possible.
- Undo/redo is now a single app-wide stack: page-model edits plus
  stylesheet, CMS content, and asset rename/move commands, and it works
  with no page open.
- Style panel: shorthand values now split correctly around `clamp()`/
  `min()`/`var()` in properties like `gap` and `flex`; "Add custom styles
  in" now defaults to the file that already defines the selected rule;
  fixed a prop-field key bug that leaked orphaned fields when switching
  between conditional variants.
- Navigator now reads `class:list` for labeling, and folds a comment
  directly above an element into that element's row.
- Asset previews are now served over a scoped protocol so thumbnails and
  font previews work correctly in dev; added GitHub publishing states, a
  branch-switch guard for uncommitted changes, and an Attributes section
  for components using `...rest`.

## [0.1.3] - 2026-07-30

Visual style panel, CMS panel, and style-write fixes.

- Added the visual style panel, driven by the project's own CSS:
  stylesheets and page `<style>` blocks stand in for design-tool embeds,
  with CSS custom properties surfaced as variables.
- Added the CMS panel over JSON collections, with reference tracking to
  keep bindings pointed at the right entries.
- Fixed several style-write bugs found while wiring the panel to the
  canvas: a one-edit-behind bug in Astro's dev server for `<style>` blocks,
  a multi-second lag between committing an edit and seeing it (now ~50ms),
  a clip-path editor that silently failed to write, gap properties only
  recognizing legacy aliases, and `var()`-referencing values being
  misclassified as colors and hiding font/keyword pickers.
- Hovering a dropdown option now previews it live on the canvas; canceling
  the selection restores the original value.
- Fixed loop-child outlines only being labeled on the first rendered
  instance instead of every instance.

## [0.1.2] - 2026-07-30

Version bump only; no functional changes beyond 0.1.1.

## [0.1.1] - 2026-07-30

Initial release — Stacki, a visual builder for Astro.

- **Pages**: browse, create (including nested routes), and delete pages
  under `src/pages`.
- **Layouts**: choose which layout wraps a page and edit its props.
- **Components**: every component under `src/components` is available in
  the palette; drag or double-click to insert, drag to reorder.
- **Props**: a props panel reads each component's `interface Props` /
  `Astro.props` destructure and generates typed fields (text, number,
  checkbox).
- **Live preview**: runs `astro dev` for the opened project and embeds it,
  with auto-save (300ms debounce) driving Astro's own hot reload.
- **Git & GitHub**: a branch chip shows current branch/dirty state, with a
  dropdown to switch/create branches, commit, push, or publish a new repo
  via the `gh` CLI.
- **Code fallback**: pages with markup too complex for the visual model
  open in a code editor instead, non-destructively.
- **New project**: scaffolds a minimal Astro starter (layout + 5 components
  + home page) and runs `npm install`.
- Release pipeline: signed, notarized macOS and Windows builds produced by
  CI on a pushed `v*` tag, with `electron-updater` auto-update.
