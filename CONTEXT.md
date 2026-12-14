# AtomCrafter

A visual builder for Astro projects — an Electron app whose renderer edits pages,
components and styles against a live preview. This glossary fixes the words the
codebase and its issues use, so the same concept isn't called three things.

## IPC boundary layer

Renderer code talks to the Electron main process through `electron-renderer/platform/ipc.ts`, which wraps
`window.bridge` calls in a typed `Result<T, IpcError>` shape. Callers should not import
`ipc.*` directly for the three primary domains — instead use the repository modules:

- `electron-renderer/platform/pageRepo` — all page read/write operations (`ipc.page`). `read` is the one repo call that does more than delegate: it decodes the model with `decodePageModel` (`shared/domain/pageModel.ts`) into the `Node` union (`shared/domain/pageNode.ts`), and a model the decoder rejects comes back not editable, as source only, with the decoder's reason
- `electron-renderer/platform/styleRepo` — stylesheet list/read/write (`ipc.style`)
- `electron-renderer/platform/assetRepo` — asset list/upload/move/delete (`ipc.assets`)

Each repository exports a `makeXxxRepo(api)` factory that accepts the IPC slice as a
plain object, giving tests a seam without requiring `vi.mock` of the full IPC module.
The singletons (`pageRepo`, `styleRepo`, `assetRepo`) wire the real `ipc.*` at module
load time. See ADR-0012 for the rationale.

Terms are added lazily, as they get resolved. An empty section is not a gap.

## Language

### Keyboard shortcuts

**Command**:
A single user-facing action that has at least one key binding — the unit the
shortcut registry stores. Distinct from the keys that invoke it: Redo is one
command with two bindings, not two shortcuts.

The bindings of one command are **interchangeable** — every entry in `keys` does the
same thing, which is what makes `keys[0]` merely the **primary binding** rather than a
different action. It follows that a control offering a fixed set of choices, one key
each, is that many commands and not one command holding that many bindings: the four
canvas **breakpoint** keys are four entries, as `showStylePanel` / `showSettingsPanel`
already were. The seam that forces it is the **shortcut tooltip**, which resolves a
label and a binding from one command id and so cannot serve two buttons.
_Avoid_: shortcut (ambiguous — it names both the action and the keys), action, hotkey

**Accelerator**:
The canonical written form of a key binding, in Electron's notation
(`Shift+CmdOrCtrl+Z`). The one notation the registry stores; platform display
(`⇧⌘Z` vs `Ctrl+Shift+Z`) is derived from it at render time, never stored.
_Avoid_: keybinding string, key combo, hotkey

**Primary binding**:
`keys[0]` of a command — the one binding the native menu and the shortcut tooltip
show. Every other entry in `keys` is an **alternate binding**, shown only in the
shortcuts panel.
_Avoid_: default binding, main shortcut

**Scope**:
The conditions under which a command can **hear** its accelerator at all. A property
of the command, not of a binding, so it holds for every entry in `keys` — two
bindings wanting different scopes are two commands. Written as a set drawn from one
closed vocabulary, each term carried positively or negatively, a term left unstated
meaning the command does not care. The vocabulary has two axes:

- **Focus context** — `not-in-text-field`, `not-in-code-editor`, `not-on-activatable`.
  These only ever subtract: nothing is scoped _into_ a focus context, because a
  command that fires only inside one is **widget-local** and not registry material.
- **App mode** — `preview`, `cms`, `code-dock`, `code-fullscreen`, `drilled-in`,
  `modal`. Either polarity.

Deliberately coarser than the guard a handler actually runs. Scope says what could
make two commands hear the same key; it never says what either would do with it.
_Avoid_: context, when, enabled (each suggests **applicability**, which scope excludes)

**Focus context**:
Where keyboard focus sits when a key is pressed, as the negative-only axis of the
**scope** vocabulary — `not-in-text-field`, `not-in-code-editor`, `not-on-activatable`.
The one axis a **command** shares with **widget-local** handling: the **matcher** derives
these terms on a command's behalf, and a widget-local handler asks the same question of
the same element before acting on a bare key. Because both need the same answer, there is
one answer, and neither owns it.

Being *in* a focus context is what makes handling widget-local, which is why the axis
never appears positively in a command's scope. See
[ADR-0006](docs/adr/0006-focus-context-shared-module.md).
_Avoid_: focus state, typing check, input focus

**Applicability**:
Whether a command has anything to act on right now — a node selected, the page
editable, the clipboard filled, history to undo. Distinct from **scope** and
deliberately outside it: two commands that both need a node selected are no less in
conflict for it, so applicability can never excuse a **collision**. It is also the
open-ended axis, growing with every command added, where the scope vocabulary is
closed.
_Avoid_: scope, availability

**Matcher**:
The single seam that decides whether a keypress belongs to a **command** — the one
place accelerator notation is reconciled against a keyboard event, which every
**app-wide listener** carrying a **global shortcut** asks instead of comparing keys
itself. It owns both halves of that question: the key comparison and the command's
**scope**. It never answers **applicability**, so "this keypress is `⌘C`, and `⌘C`
can be heard here" is its business, while "there is a node selected to copy" is the
handler's. Scope terms it can derive from the keypress and the document it derives;
terms describing app mode are told to it.

Deliberately one function rather than a rule enforced across many listeners: the
translation is the part that is hard to get right, so it is concentrated where it can
be tested directly. See
[ADR-0004](docs/adr/0004-accelerator-matching-key-vs-code.md).
_Avoid_: dispatcher, router (it decides, it does not deliver), key handler

**Collision**:
Two commands collide when, on some supported platform, their accelerators resolve to
the same physical key combination **and** their scopes intersect. Scopes intersect
unless some term appears in both with opposite polarity. Sharing an accelerator is
not itself a collision — three handlers share `Escape` legitimately, separated by
app mode (see [ADR-0003](docs/adr/0003-escape-precedence-by-declared-scope.md)).

A collision is always a defect, never an acknowledged exception, and has exactly two
resolutions: separate the scopes, or merge the pair into the one command it was.
Main-process accelerators share this single space: the native menu consumes the key
before the DOM sees it, so a menu accelerator declares the empty scope and therefore
collides with any renderer command on the same combination — the silent kind, where
the renderer handler is simply dead.
_Avoid_: conflict, clash, duplicate binding

**Registry validation**:
The check over the registry's declared data — every rule that can be decided without
reading a line of app source. It holds **collision** detection alongside the accelerator
notation rules, since both take the same input, fail at the same moment, and answer the
same question: is what we have declared coherent? Contrast the **declaration lint**,
which is the check that must read source.
_Avoid_: collision guard, registry validator (name the check, not a component)

**Declaration lint**:
The check that every **app-wide listener** declares what its binding is, carrying
`// global-shortcut:` or `// widget-local:` with a reason — or, in `electron-main/` only,
`// key-relay:`, for the one listener that declares no binding at all. It asks the source
to declare itself rather than inferring: it never reads a handler body, and an undeclared
listener is a failure, as is a `key-relay:` marker under `electron-renderer/**`, where every listener
does carry a binding. See
[ADR-0005](docs/adr/0005-shortcut-enforcement-by-declaration-marker.md) and
[ADR-0007](docs/adr/0007-canvas-keys-relayed-not-matched.md).
_Avoid_: listener lint, shortcut lint (it checks declarations, not listeners or keys)

**Global shortcut**:
A key binding that belongs to the app as a whole and is therefore registry
material. Contrast **widget-local** handling — Enter/Escape/arrows scoped to one
control — which is an ambient UI convention, is not a command, and never appears
in the registry, the shortcuts panel, or a shortcut tooltip.

The test is what the binding **is**, not where its listener is registered, and not
which file it lives in. `electron-renderer/primitives/ui/Panel.tsx` registers on `window` from inside one
component and its panel toggles are commands. That component renders `electron-renderer/primitives/ui/Rail.tsx`.
`electron-renderer/features/style-panel/components/ColorPicker.tsx`
registers on `window` too and is widget-local. See
[ADR-0002](docs/adr/0002-registry-membership-by-intent.md).
_Avoid_: app shortcut, system shortcut (means something else — an OS-level binding)

**App-wide listener**:
A `keydown` listener registered on the app's own `window` or `document`, as opposed to
one bound to a specific element. A structural property, and deliberately **not** a
synonym for **global shortcut** — most app-wide listeners in this codebase are
widget-local handlers that simply reach for the document. It is the property the
declaration lint scans, not the property that decides registry membership.

"The app's own" is the load-bearing half. A listener on a **key relay**'s `window` is
structurally identical and semantically the opposite: that window belongs to the
previewed site, and the listener exists precisely because it is not the app's.
_Avoid_: global listener (invites conflation with **global shortcut**)

**Key relay**:
A listener whose only job is to re-inject keys across a focus boundary it does not own,
carrying no binding of its own. The canvas iframe is the only one: keyboard focus lands
inside the previewed site, so keys pressed there never reach the app, and the relay
forwards them out to be replayed on the app's `document`.

A relay is neither a **global shortcut** nor **widget-local** — those name what a
binding *is*, and a relay declares no binding. It resolves nothing and matches nothing:
it decides only whether a keypress is worth carrying, and the app's own **app-wide
listeners** decide what it means on arrival. That ignorance is the point — a relay that
named commands would be a second **matcher**, drifting silently against the registry.
See [ADR-0007](docs/adr/0007-canvas-keys-relayed-not-matched.md).
_Avoid_: forwarder, bridge, proxy listener, canvas shortcut handler

**Breakpoint**:
A project-owned width band (label, width, icon) editing responds to — Desktop, Tablet
portrait, Mobile landscape and Mobile portrait by default, or as many as a project
defines. A property of the project, not the canvas: it's written to disk
(`.atomcrafter/breakpoints.json`), same as any other project setting. Exactly one breakpoint
is flagged **base** — unqualified, no media query — and every other breakpoint
cascades from it; any breakpoint can be base, not only the widest. A non-base
breakpoint may be **paused**: its authored values stay in the compiled style model,
but its `@media` block is skipped on regenerate until it is unpaused.

A breakpoint's id is a branded `ProjectBreakpointId` (`shared/breakpoints.ts`): it is
minted only by the list decoder (`isValidBreakpointList`), the seeded defaults and
`uniqueBreakpointId` (plus the tests' `bp()` helper); any other string is resolved
against the list (`findBreakpointId`). The **breakpoint view-mode** spellings `canvas` and `custom` are
**reserved** and can never be a breakpoint id: a new breakpoint labelled "Canvas" is
suffixed like any other clash (`canvas-2`), and a breakpoints file on disk using one is
**rejected** as invalid — read returns an error and the project falls back to the
defaults, the same as for a list with no base. (Rejected rather than renamed: renaming
would silently orphan the styles compiled under the old id.)

The code says *breakpoint* too (`activeBreakpoint`, `setActiveBreakpoint`,
`selectActiveBreakpoint`), including PreviewPane chrome class hooks
(`.breakpoint-btns` and friends). *Device* is **not** the word to use. Showing
every width at once is not a device, so the "all" choice has to be described as
something other than what the others are; *breakpoint* covers all of them, and
matches the CSS bands the choices actually are. Distinct from the **active
breakpoint**, the canvas's own state, and from the **canvas**, the region of the
UI, whatever breakpoint it's showing. See
[Breakpoint versatility](https://github.com/apexshift/atom-crafter/issues/193).
_Avoid_: device, viewport, screen size, canvas (the region, not the width)

**Active breakpoint**:
Which of the project's breakpoints the editing canvas is currently rendering, or "All"
— a canvas view mode showing every breakpoint at once, not a breakpoint in its own
right. The canvas's own state, not the project's: switching it changes what the editor
shows, never what is written to disk. Distinct from **breakpoint**, the project-owned
definition it's displaying one of. In code (`activeBreakpoint`) it holds a project
breakpoint id or one of two **breakpoint view-modes**: `canvas` (All) and `custom` (a
dragged or typed width that matches no button). It is typed `ActiveBreakpoint`
(`electron-renderer/app/canvas/activeBreakpoint.ts`), a closed union of the branded `ProjectBreakpointId`
and the two view-modes — an arbitrary string is neither. The view-modes' spellings are
defined beside the breakpoint list (`shared/breakpoints.ts`, where they are **reserved
ids**); everything else reads them through `isViewMode` / `isAllView` /
`isCustomView` and the `ALL_VIEW_MODE` / `CUSTOM_VIEW_MODE` constants. View-modes are
never project breakpoints, and no project breakpoint id is ever spelled like one. On
project open the canvas shows the project's base breakpoint, whatever it is named.
_Avoid_: device, current breakpoint (ambiguous with which breakpoint is base)

**Editing breakpoint**:
The project breakpoint style edits write to: the **active breakpoint**, or the base
breakpoint while a breakpoint view-mode is showing (`editingBreakpointFor`,
`getEditingBreakpoint`). Always a project breakpoint, never a view-mode.
_Avoid_: current breakpoint

**Style surface**:
Where ordinary Styles Panel edits are written — a project stylesheet or a `<style>`
block (the product term for the CSS authoring target). There is no second, non-CSS
class-style system; `nativeStylingAvailable()` is forever false (#797). Prefer this
phrase in user-facing copy over “embed” / “HTML embed” when speaking to authors.
_Avoid_: HTML embed (product voice), third-party designer class style

**Viewing · Editing**:
Canvas chrome when the width band the highlight implies and the **editing breakpoint**
disagree — All / custom **breakpoint view-modes** (edits still go to base), or after
drag/squeeze so the sliding highlight lands on a different project breakpoint than the
one last chosen. Shown as `Viewing X · Editing Y` (`viewingEditingChrome`). When they
agree, the chrome is omitted.
_Avoid_: current breakpoint, device mode label

**Responsive control indicator**:
The magenta overlay on a canvas **breakpoint** button — those buttons are icon-only, so
the dot sits over the control rather than beside a text label — marking that this
breakpoint has its **own authored** values that differ from the **active breakpoint**
("differs from here"). Narrower breakpoints that only inherit via the cascade do not
get a dot. **Paused** breakpoints are omitted — their media never matches, so a
“would render differently” cue would lie. A convenience cue, not a value: clicking the
button still switches the canvas to that breakpoint (pause/unpause stays in the
Breakpoint Manager). Distinct from the style panel's blue/orange property-label
coloring, which answers a different question (does the *picked selector* set this
here, versus another selector or a value inherited from a wider breakpoint / Base).
Orange tip copy distinguishes those two cases; the panel’s Style signals legend
names blue / orange / magenta together (#800). Magenta also appears on property
labels when that property differs at another authored breakpoint (#801), with
paused tiers omitted — same rule as the canvas buttons.
_Avoid_: style-panel control dot, responsive badge

**CommandRegistry**:
The thin `id → handler` map at `electron-renderer/app/shortcuts/commandRegistry.ts` that lets the
command palette (and future callers) invoke a shortcut by id without duplicating the
labels and keys that `SHORTCUTS` already owns. `register(id, handler)` adds a handler;
`invoke(id)` calls it (no-op if none is registered yet, throws for an id not in
`SHORTCUTS`). Handler coverage is phased: Wave 1 wires the 15 store-backed ids
(`registerWaveOneHandlers` in `waveOneHandlers.ts`); Waves 2–3 will add dock/preview
and editing commands as their state is lifted out of `App.tsx`.

Not to be confused with an **UndoCommand** (see *Undo*), the reversible edit
the undo stack holds. An UndoCommand can be stacked and walked back; a
CommandRegistry handler is a one-shot invoke with no undo mechanism of its own.
_Avoid_: UndoCommand registry, action registry (this is just a lookup map; it holds
no undo)

**Shortcuts panel**:
The in-app dialog listing every registry command, grouped by category and
filterable. Its scope is shortcuts and nothing else.
_Avoid_: help panel, cheat sheet, shortcut modal, command palette (it is read-only
and launches nothing)

**Help menu**:
The native Electron menu that opens the shortcuts panel. The menu may later gain
unrelated items; that does not widen the panel's scope. Distinct from the panel
it opens.
_Avoid_: using "Help" for the panel itself

**Shortcut tooltip**:
The shared tooltip shown on hover or focus over a UI element that has an
associated command, naming the command and its primary binding. Distinct from
explanatory help prose opened by an explicit click, which is not driven by the
registry.
_Avoid_: title (the native `title` attribute is what it replaces), hint, popover

### UI widgets

**Widget**:
A reusable piece of Atom Crafter's own interface — a control, or a composite of
controls — that is **independent**: props in, callbacks out, with no reach into IPC,
app state, or any panel. Independence, not size or consumer count, is what makes
something a widget, so a large composite qualifies and a small entangled one does not.
_Avoid_: component (that word names what a *user* builds and edits in a project),
primitive (excludes composites), control (excludes composites)

**Consumer**:
UI that is built *from* widgets and is not itself reusable: a panel, or a section of one.
A composite entangled with IPC or app state is a consumer until it is untangled.
_Avoid_: widget (reserve it for the independent, reusable unit)

### Compositor

**Compositor**:
`electron-renderer/app/App.tsx` — the thin React root that owns named cross-store reactions (see ADR-0009),
subscribes to exactly the selectors chrome needs, and slots either the **Welcome screen**
or the editor shell (`EditorLayout` + `useEditorSession`). It carries no panel bodies or
view registrations; those belong to the host components (`ManagerViewHost`,
`InspectorViewHost`) it mounts inside `EditorLayout`. Load-project and select-page are
use-cases the compositor invokes with toast, preview, and busy as explicit arguments; they
live in `electron-renderer/features/pages/use-cases/`. Calling a store method that expects injected deps without
passing them throws in development — the silent no-op that `wire()` once provided is gone.

`useEditorSession` only composes: each concern is its own hook (`usePreviewMode`,
`useEditorShortcuts`, `usePageData`, `useSessionView` in `electron-renderer/app/`; `useComponentDrilling`,
`usePageEditActions`, `usePageFileActions` in `electron-renderer/features/pages/`; `useHistoryActions`,
`useTourSession`, `useAssetPick`, `useIdeModeSwitch` beside their domains), and what the
canvas and inspectors show is computed by pure functions in `sessionTreeView` and
`sessionInspectorView`. `EditorLayout` arranges slots (`EditorTitlebar`, `EditorCanvas`,
`CanvasOverlays`, `EditorDocks`, `EditorOverlays`, `GitModalsHost`), each reading its own
store state rather than taking it as props.

Target size is a few hundred lines of wiring (~400); the compositor fails its own contract
if it grows past ~800 lines because that means it has absorbed host responsibilities.
_Avoid_: App, root component, main component (each obscures the boundary it enforces)

### Undo

**UndoCommand**:
One reversible edit on the editor's single undo stack: an `undo` and a `redo`, a required
`label` (its row in the **Undo history**, e.g. "Paste h2") and an optional `coalesceKey`
(edits sharing a key within one burst collapse into one step). Style-file writes, breakpoint changes and code-window saves record UndoCommands on
the page model's stack beside tree edits, so undo order matches what the user did. There
is exactly one declaration, in `engine/page/history.ts`. The style panel's host re-exports
it, and Electron never sees it.
_Avoid_: Command (that is a shortcut-registry entry, see *Keyboard shortcuts*)

**Undo history**:
The list of recorded **UndoCommand**s, opened from the third button in the live preview
toolbar's undo/redo group. Newest first; undone steps (the redo side) show dimmed above the current
point. Clicking a row undoes or redoes one step at a time until that step is the last one
applied; the bottom **Start** row undoes everything. A coalesced burst is one row.
Rows name the element the way **Structure** does ("Edit theme on Section / hero"). A
dropdown's hover previews are not steps: only the pick is, and its undo goes back past them.
_Avoid_: History (that is the git timeline panel, ⌥H), undo stack (the data, not the list)

### Editor modes

**Visual mode**:
The default editor surface: canvas, manager rail, and visual panels against the live
preview. One of two top-level modes; the other is **IDE mode**.
_Avoid_: Design mode, canvas mode, builder mode

**Element class**:
A class of the form `ace-` plus six random lowercase letters or digits and two check characters computed from them, with at least one digit, unique in the project. Only the app makes one: a class the user writes by hand, such as `ace-header`, never has valid check characters, so it is never an element class, and an element class edited by hand stops being one. Every element inserted into the **page model** gets one at insertion, whether it is added, pasted, duplicated, wrapped around others or unlinked from a component, and keeps it. Elements that never render a box (`head`, `title`, `meta`, `link`, `base`, `script`, `style`, `template`, `slot`, `br`, `wbr`) get none, and a component instance gets one only if the component accepts a `class`. A copy gets fresh element classes carrying the originals' rules. An element that predates this, or was written by hand, gets one on its first committed style edit, never on selection or when a page opens. It is the element's own handle and the default target of its style edits, even when the element also has shared classes. It is never renamed. **Move to a class** moves its rules into a shared class and adds that class to the element, which keeps its element class. When its rules and a shared class's rules set the same property, the element class wins, in every state: its plain value beats a shared class's hover. CSS the app did not write can still beat it. An element class with no rules still ships in the source and the built site.
_Avoid_: atom-uuid (it is not a UUID), atom class, element ID, default class

**Element stylesheet**:
`src/styles/elements.css`, the one project-wide stylesheet that holds every **element class** rule, outside any cascade layer. The app owns it. The app creates it the first time it writes an element-class rule, and a page imports it once one of its elements has such a rule. Copying an element copies its rules inside this file, so a paste on another page keeps the look. Deleting an element removes its rules from this file only and never touches the user's own stylesheets.
_Avoid_: elements.css (in prose), element sheet, ID stylesheet

**Layered stylesheet**:
A project stylesheet or `<style>` block whose first rule is the order line `@layer ac.reset, ac.framework, ac.theme, ac.shared;`. Every rule the Style panel writes in it, with its states, breakpoints, queries and nesting, goes inside its one `@layer ac.shared { … }` block, which the first write creates right after the order line. A rule outside that block stays where it is: an edit changes it in place, and the style model never claims it. The Style panel never writes the order line. A stylesheet without it is unlayered and keeps getting unlayered rules. The **element stylesheet** never carries the order line, so **element class** rules stay unlayered and win over shared classes. A new project's layout `<style is:global>` block is layered. It holds the order line, then the **Design System** import into `ac.framework` when the project has one, then an `ac.reset` block with the one rule `[hidden] { display: none !important; }`, then the starter rules inside `ac.shared`. `ac.theme` is reserved and empty.
_Avoid_: layered file, cascade-layer stylesheet

**Layer upgrade**:
Turns an existing project's styles into **layered stylesheets**. It never runs on its own. A banner offers it when a project with no `cssLayers` in **project meta** opens. Not now hides the banner until the app quits, and Don't upgrade records `cssLayers: "declined"` so the banner stops asking. The Data Sources panel offers it at any time. The preview lists every file it will change, each with a checkbox, all ticked. A ticked stylesheet or `<style>` block, scoped or global, gets the order line, and its rules move into `ac.shared`. The **Design System** stylesheet is imported into `ac.framework`. CSS imported from a package or a URL moves into `src/styles/third-party.css`, an app-owned stylesheet that imports it into `ac.framework`. An unticked file stays unlayered. Applying is one undo step and sets `cssLayers: 1`.
_Avoid_: layer migration, auto-upgrade

**Hidden element**:
An element with the `hidden` attribute in the source, so it is hidden on the built site and on the canvas. **Hide element** sets it, and it holds even when the element's own styles set a `display`. Distinct from an element hidden on the canvas only, which is a temporary editing aid that is never written to the source.
_Avoid_: invisible element, display none

**Label**:
The name a user gives an element in **Structure**, written as the comment directly above that element. The element's row and its **Undo history** row read "Section / hero". Renaming the row edits the comment, and clearing the label removes it. A new label is a comment that is not output to the built site. A label the user wrote as an HTML comment keeps that form. Without a label, an element is named by its tag or component and its first class that is not an **element class**.
_Avoid_: note, custom name, alias

**Structure**:
The tree of the open page on the manager rail. A row is a page-model node, or a
**pseudo layer**, and it is named the way **Undo history** names that element
("Section / hero"). The rail tab and the panel heading both read Structure.
Keyboard commands that edit that tree (delete, duplicate, convert, and the rest)
share this name as their shortcut category. The in-memory tree is the **page model**.
_Avoid_: Navigator

**Interaction**:
A canvas behaviour in **Visual mode**. On, the previewed page receives pointer input as a
visitor would, and selection and hover are hidden. The open page does not change. Off, the
canvas selects and hovers. It does not apply while the **active breakpoint** is the All
view-mode. Not an editor mode, not a **breakpoint view-mode**, and not the app mode
`preview`, which replaces the editing canvas with the live site.
_Avoid_: interaction mode, preview mode, select mode

**Column guides**:
Columns and gutters drawn on the **Visual mode** canvas. The toolbar control is
labelled Guides and sits in the canvas toolbar immediately before
**Interaction**. Its settings popover anchors to that button. There is no
accelerator. Changing these settings is not an **UndoCommand**. They stay
available while the **active breakpoint** is All, with the same settings on every
frame. While **Interaction**
is on they stay visible and do not take the pointer. They are not drawn in the
full-site `preview` app mode. `--site-columns`, when the project defines it, is a
**Design System** custom property that supplies the column count only. A typed
count replaces it until the user follows the token again. Gutter, colour, and
opacity are always manual. Not an editor mode, not **Interaction**, and not a
**breakpoint**.
_Avoid_: column overlay, column mode, guides mode

**Column guides settings**:
`.atomcrafter/column-guides.json`. Whether **column guides** are showing, the
column count, whether that count follows `--site-columns`, and the gutter,
colour, and opacity. It travels with the project and is not gitignored. Written
on the first change, not when a project opens. An absent file means hidden, 12
columns, gutter `24px`, colour `#22d3ee`, opacity `0.35`, following
`--site-columns` when that value is a positive integer. Gutter is any CSS length,
colour any CSS colour, opacity a number from 0 to 1. A file that does not parse,
or a field that is not valid, stays on disk. The canvas uses the default for the
bad part until the next successful edit, which writes a valid file.
_Avoid_: guides preferences, localStorage guides, session guides

**Pseudo layer**:
A synthetic **Structure** row labelled `::before` or `::after`, for one generated box,
drawn as a child of the page node whose rendered element generates it. A
component instance gets one only when it renders exactly one top-level element
and that element generates the box. `::before` is the first child and
`::after` is the last. The row is present only while that box is generated: at the
**active breakpoint**, at the **editing breakpoint** while All is showing, or at the
custom width while custom is showing. Selecting it marks this row selected, leaves
the parent expanded, and sets the selection's **pseudo-element scope**. The canvas
outline stays on the element. Hovering the row highlights the parent element on
the canvas. The generated box has no hit target and no outline. When the box stops
being generated, the row disappears. Structural edits stay on the page node.
_Avoid_: pseudo node, layer

**Pseudo-element scope**:
Which generated box the current selection is styling: `before`, `after`, or none,
carried with the selected page node. None means the element itself. While it is
`before` or `after`, the Style panel shows only that box: the active selector is
the element's selector with that pseudo appended, and a picked or typed selector
keeps this scope unless it names the other pseudo, which switches the layer.
Clicking the element row, or the element on the canvas, clears it. When the box
stops being generated, this scope clears and the page node stays selected, so the
Style panel shows the element again.
_Avoid_: pseudo selection, pseudo id

**Selector preset**:
A Style panel control that creates or selects a common interaction state or
pseudo-element on the active class or simple selector without typing CSS.
The shipped set is Hover (`:hover`), Focus (`:focus`), Active (`:active`),
Before (`::before`), and After (`::after`). A preset uses the same chip and
typed-add write path as **Add a selector**. It does not replace selector chips
as the edit target, and it is not canvas **Interaction** mode. Before and After
presets that create a missing pseudo seed enough `content` for a **pseudo layer**
to appear when the box was not generated yet.
_Avoid_: state switch, Bricks selectors menu, pseudo picker (prefer this term)

**Undo while typing**:
An **UndoCommand** on the editor's single undo stack, recorded while a Style panel field still has focus. That includes a token value field and the raw CSS view. A burst of typing collapses to one **Undo history** row. The field does not keep a second undo stack of its own.
_Avoid_: native field undo, contentEditable history

**Variable chooser**:
The list of custom properties the Style panel offers while the author types `var(` or `--` in a value field. The picker already on that field stays. A variable with a known type is offered only when it fits the property being edited. A custom property with no known type is still offered. Moving through the list patches the canvas in place. That patch does not write the **style surface** and is not an **UndoCommand**. The committed pick writes the style surface, and that write is the step.
_Avoid_: variables panel (the left-rail matrix), variable dot

**Fuzzy class suggestion**:
A class name drawn from markup or scripts under `src/` or `public/`, offered as the author types in Add a selector. Typing a fragment such as `btnprim` can offer `button-primary`. A class name that appears only in a stylesheet is not part of this set. The selector field still offers those names by substring. The Settings class field is not this offer. Multi-select has no selector field, so Add class there is this offer.
_Avoid_: stylesheet selector, class index (that is the store, not the offer), selector field, Settings class field

**Nested selector**:
A selector written with CSS nesting, such as `.parent { &:hover }`, typed on the same chip path as **Add a selector**. The **style surface** stores it as nesting. It is not a **Selector preset**, and it does not add a second control beside that preset.
_Avoid_: Selector preset, state switch

**IDE mode**:
The Monaco-centred editor surface: **File tree** plus whole-file buffers, entered via the
**Mode toggle**. Syncs back to the **page model** on apply-on-exit (see the IDE-mode map).
Distinct from the **code dock**, which is a Visual-mode panel, not a mode.
_Avoid_: Code mode, code view, Monaco mode

**Mode toggle**:
The title-bar control that switches between **Visual mode** and **IDE mode**. A segmented
control labelled Visual | Code, placed immediately before the project name, shown only when a
project is open. Not the code-dock button (also labelled in places as "Code").
_Avoid_: view switcher, Design/Code toggle, editor switch

**File tree**:
The project explorer in **IDE mode**: the whole project on disk (minus gitignore,
`node_modules`, and `.git`), with single-click open into Monaco and full create / rename /
delete. Distinct from the History/commit **FileBrowser** widget, which is a different
surface that happens to also list files.
_Avoid_: FileBrowser (that names the History/commit widget), file explorer, sidebar tree

**Dirty buffer**:
An open Monaco buffer in **IDE mode** whose in-memory text differs from what is on disk.
Cleared by Cmd+S (active file) or by **Apply-on-exit**. Distinct from the page model's
`dirty` flag in **Visual mode**.
_Avoid_: unsaved file, modified tab (when naming the domain state)

**Apply-on-exit**:
The v1 sync contract for **IDE mode**: leaving IDE writes dirty buffers to disk (Apply)
or abandons them (Discard), then reloads the **page model** before **Visual mode**
continues. Cmd+S may write the active file earlier; it does not replace this boundary.
See [ADR 0013](docs/adr/0013-ide-mode-apply-on-exit.md).
_Avoid_: live sync (the deferred evolution), auto-apply, flush-on-toggle

**IDE shell**:
The **IDE mode** workspace chrome: resizable **File tree** beside a custom tab strip and
Monaco editor, plus a minimal status bar (line/col, language). Title bar keeps site
title, **Mode toggle**, and GitChip; the Visual workspace (manager rail, inspector,
canvas) and Visual docks (code dock, terminal, anim) are unmounted. Monaco theme follows
the app theme.
_Avoid_: IDE layout, code workbench, VS Code chrome

**IDE session state**:
Per-project persistence for **IDE mode**: ordered open tab paths, the active path, and
File tree width. Stored in `localStorage` keyed by project path; written on every
change. Dirty buffer text is never persisted. Missing paths are dropped on restore.
_Avoid_: IDE layout cache, workspace state (too broad), Monaco view state (cursor/scroll
are out of v1 scope)

### Style panel

**Style panel host**:
The data and callbacks `StylePanel` pushes into `EmbedEditor` so it can style the
selected element — the selected node, active breakpoint, open file, stylesheet list, and
write-back callbacks. It lives in `useStyleStore`; the module-level singleton that
held it (`HostState` with `setHost` / `getHost` / `onHostChange`) is gone (#713).
_Avoid_: HostState (the deleted singleton's name)

**`useStyleStore`**:
The Zustand store at `electron-renderer/features/style-panel/useStyleStore.ts` that is the authoritative source
of truth for style panel host state. `StylePanel` writes into it during its render (not
in an effect) so `EmbedEditor` sees current host data before its own effects run.
`EmbedEditor` writes back one field (`differingBreakpoints`) via `setDifferingBreakpoints`, from `useBreakpointDots`.
All other host fields are written only by the host (`StylePanel`, `VariablesView`).

**Host reader**:
The `{ getState, subscribe }` interface (`HostReader`, `electron-renderer/features/style-panel/lib/host-reader.ts`)
through which style-panel lib code reads host state instead of importing the store.
`getState()` returns a **host snapshot** (`HostSnapshot`: host data plus host
callbacks). Production uses `styleStoreReader`, which notifies on a coalesced microtask;
tests use a fake. See ADR-0010's addendum.
_Avoid_: calling it "the host" (that is the data it reads), `getHost` (the retired wrapper)

**`setHostData(patch)`**:
The store action that merges a partial host-data update. No-op coalescing: if no field
reference in the patch changes, subscribers are not notified. `StylePanel` calls it on
every render cheaply because of this.

**`setDifferingBreakpoints(ids)`**:
The store action `EmbedEditor` calls to write back the set of project breakpoint ids
whose resolved values differ from the active breakpoint. Set-semantic equality: order of
the incoming array does not matter.

**`HostData`**:
The exported type from `useStyleStore.ts` that names all host-data fields; `HostCallbacks`
names the callbacks stored beside them. Together they are the style panel host contract.
_Avoid_: `HostState` (deleted in #713)

**`StylePanelContext`**:
The React context at `electron-renderer/features/style-panel/StylePanelContext.tsx` that carries EmbedEditor's
ephemeral UI-local state so sections can read it directly instead of receiving it as
drilled props. Provided by `StyleCard` (`StyleCard.tsx`, rendered by EmbedEditor); consumed by sections via
`useStylePanelContext()`. Scope: state that does not survive across mounts and is not
read outside the style panel. Distinct from `useStyleStore`, which owns host-data that
survives remounts and is written from outside.

Contract fields: `read`, `busy`, `setProp`, `clearProp`, `liveSetProp`, `onProvenance`,
`onSelectSelector` (the common section write/read surface); `activeSelector`, `sourceSel`,
`currentBreakpoint`, `effectiveSource`, `embedList` (the panel's in-flight selector and
source state).

**`useStylePanelContext()`**:
The hook wrapper for `StylePanelContext`. Throws if called outside the provider so
missing-provider bugs are caught at runtime, not silently. Sections call this instead
of receiving a `Props` argument — the returned object is structurally compatible with
each section's local `Props` type so existing `{...props}` spreads continue to work.

**`useStyleViewStore`**:
The Zustand store at `electron-renderer/features/style-panel/useStyleViewStore.ts` that owns the active view
mode for the inspector's Style tab. Fields: `view: 'tokens' | 'css'` and `requestView`
(a callback set by `StyleCard` so the inspector body can ask for a view change without
knowing `StyleCard`'s internals). The inspector body (`electron-renderer/features/style-panel/style.tsx`)
reads `view` and `requestView` from this store and renders a two-segment icon toggle in the
panel footer via `usePanelViewHead`'s third `foot` argument.
In `'css'` view, `StyleCard` renders an "Edit Rule" accordion containing a CodeMirror
editor pre-seeded with the raw CSS for the selected rule. A ghost save icon button in the
accordion header is enabled only when the editor content differs from the seeded value
(`isDirty`). Switching back to `'tokens'` while the editor is dirty triggers an automatic
save attempt before the view changes. Toast feedback for save success and failure is fired
via `useWorkspaceStore.getState().setToast()` directly (no prop threading).
_Avoid_: calling this "the view store" without qualification — `useStyleStore` is a
different store that owns host-data, not view mode.

### Component props

**Prop**:
One named slot a component or layout declares — its name, type, default, and whether it
is required. The shared atom behind both the schema and the values a placement supplies.
Distinct from the React props a **widget** receives.
_Avoid_: property, field, attribute (when naming the declared slot)

**Prop schema**:
The ordered set of **prop** declarations on a component or layout's definition file —
the shape that file accepts. Edited only while that definition is open (drilled-in).
_Avoid_: properties, prop definitions, Content (that names the node's children), Props
(as a mode name for this side alone)

**Instance props**:
The values and bindings supplied for a **prop schema**'s slots on one placed usage of a
component or layout. Attribute/bindings only — not the node's **Content**.
_Avoid_: Content (as a name for this side), prop values, properties, prop definitions

**Content**:
A node's children — text, marks, and nested elements in its element body or default
slot. Distinct from **instance props**, which are attribute/bindings only. Still edited
in Settings alongside instance props.
_Avoid_: children, inline body, body

### Content collections

**Glob collection**:
An Astro content collection whose loader has `kind: 'glob'` — one file per entry, stored
under a base directory. Create means writing a new file; delete means moving that file to
the OS Trash. The editor fully supports create/delete for glob collections.
_Avoid_: file-per-entry collection

**File collection**:
An Astro content collection whose loader has `kind: 'file'` — all entries are stored
inside a single data file (JSON, YAML, CSV, etc.), identified by their position or key
within it. The editor can browse and edit entries but does not support create/delete via
the glob create path; those actions are hidden in the UI.
_Avoid_: single-file collection

**Custom collection**:
An Astro content collection whose entries are produced by a project-supplied loader
(`kind: 'custom'`). The editor cannot write to it — entries are rebuilt from scratch on
every sync. Shown read-only in the UI.

### Design System and starters

**Design System**:
The project-owned token and type scale the editor can edit — colours, typography,
spacing, and related preferences — persisted in the open site and emitted as CSS
custom properties the preview can use. Formerly called Framework in the product.
Distinct from the app's own UI tokens (`electron-renderer/primitives/tokens/`), which style Atom Crafter
itself and are not a user-project Design System.
_Avoid_: Framework (product sense), theme, brand kit, app design tokens

**Design System panel**:
The left-rail manager surface that edits the project's **Design System**. Shown
only when the open project carries **Design System entitlement** (created from
the **Design System starter**).
_Avoid_: Framework panel

**Design System starter**:
The in-app new-project option that scaffolds an Astro site already seeded with
**Design System** settings and CSS, and writes **project meta** that grants
**Design System entitlement**. Additive beside Lumos, Empty Astro, and WordPress
Headless — it does not replace them. Surfaced as **Atom Design System**.
_Avoid_: framework starter, atom starter

**Project meta**:
`.atomcrafter/project.json` — durable project provenance such as which starter
created the site, whether it has **Design System entitlement**, and which
cascade layers version it started with (`version`, `starter`, `designSystem`,
`cssLayers`). Every in-app scaffold writes it. Its `starter` is `empty-astro`,
`wordpress-headless` or `atom-design-system`, and a new project has
`cssLayers: 1`. Lumos projects have none. The **layer upgrade** sets
`cssLayers: 1` when applied and `cssLayers: "declined"` when declined, and
creates the file with `starter: "existing"` when there is none. Separate from
Design System settings so resetting tokens does not erase provenance.
_Avoid_: project config, starter marker, root `atomcrafter.project.json`

**Design System settings**:
`.atomcrafter/design-system.json` — the editable Design System token document.
Emitted CSS lives at `src/styles/design-system.css` (layout `@import`), not under
`.atomcrafter/`. In a **layered stylesheet** the import goes into `ac.framework`,
right after the order line. Formerly `atomcrafter.framework.json` / `src/styles/framework.css`.
_Avoid_: framework.json, framework.css (product sense)

**Design System entitlement**:
The condition under which the **Design System panel** may appear: the open
project was created from the **Design System starter** (recorded in **project
meta**) and carries the seeded Design System artifacts. Copying settings/CSS
into a project alone does not grant it.
_Avoid_: framework enabled, has framework

### WordPress connector

**WordPress source**:
A project-level connection to a WordPress site's REST API — a site URL and a chosen set of **WP content types**. At most one per project in v1. Public-only (no auth). Stored in `.atomcrafter/sources.json` and reflected on disk as the **WP loader file**.
_Avoid_: WP integration, WP connection, WP plugin

**WP source config**:
The record inside `.atomcrafter/sources.json` that defines a project's **WordPress source**: the site URL and the list of selected **WP content type** slugs. Read by Atom Crafter to generate and regenerate the **WP loader file**; not hand-edited.
_Avoid_: sources config, WP settings

**WP content type**:
One selectable unit from a **WordPress source** — Posts (`post`), Pages (`page`), or any registered Custom Post Type. Each selected type becomes one Astro content collection in the **WP loader file**. Available types are discovered at connection setup by querying `/wp-json/wp/v2/types`; the resulting list is what the user ticks during setup and later edits in the **Data Sources panel**.
_Avoid_: post type, WP collection, content kind

**WP loader file**:
The Atom Crafter-generated `src/wordpress.ts` containing inline fetch code that registers each selected **WP content type** as a custom Astro content collection. A derived artefact — re-generated whenever the **WP source config** changes. Appears read-only in the CMS panel. User edits belong in IDE mode but will be overwritten on re-generation.
_Avoid_: WP connector file, WP integration file

**sources.json**:
The `.atomcrafter/sources.json` file. Records every external data source as a JSON array of source entries, each with `id`, `type`, `url`, `label`, `enabled` flag, and `contentTypes` (a cached array of `{ restBase, label }` pairs from **CPT discovery**). The **WP loader file** is regenerated from this file whenever it changes.
_Avoid_: sources config (that names the logical record; this names the file)

**Soft-disconnect**:
Deactivating a **WordPress source** without removing its configuration: sets `enabled: false` on the source entry in **sources.json** and removes that source's exports from the **WP loader file**, while retaining all configuration so the source can be re-enabled in one click.
_Avoid_: delete, remove, disconnect (reserve those for a full removal that discards the config)

**CPT discovery**:
The process of querying `/wp-json/wp/v2/types` on a **WordPress source** to enumerate available public post types. The response is filtered through the **content type denylist**, and the surviving `{ restBase, label }` pairs are cached as `contentTypes` in **sources.json**. Run at initial connection and on demand via the refresh action in the **Data Sources panel**.
_Avoid_: type discovery, post-type fetch

**Content type denylist**:
The fixed set of nine WordPress-internal post types always excluded from **CPT discovery** results, regardless of what `/wp-json/wp/v2/types` returns: `attachment`, `nav_menu_item`, `wp_block`, `wp_template`, `wp_template_part`, `wp_global_styles`, `wp_navigation`, `wp_font_family`, `wp_font_face`. Hard-coded in the discovery logic; not user-configurable.
_Avoid_: type blocklist, hidden types, excluded types

**Data Sources panel**:
The "Data Sources" tab in Project Settings where external data sources are added, edited, and removed. In v1, WordPress is the only source type. Also provides a read-only entry browser — the management surface that complements the **CMS panel**, which surfaces the same WP collections for day-to-day content browsing. See [ADR-0015](docs/adr/0015-wp-rest-over-graphql-for-v1.md) (REST vs GraphQL) and [ADR-0016](docs/adr/0016-wp-loader-inline-fetch-for-v1.md) (inline-fetch vs npm package) for the connector's key design decisions.
_Avoid_: integrations panel, site map panel, sources panel, CMS settings
_Avoid_: built-in collection, programmatic collection

**WP Field Mapping**:
One row in a **WP Collection Schema**: the association between a WP REST field key, its display label, its inferred or user-chosen type, its **Field Namespace**, and whether it is included in the generated schema. Stored as `WpFieldMapping` in TypeScript; persisted inside **sources.json** via the containing `WpCollectionSchema`.
_Avoid_: field definition, field row, field config

**WP Collection Schema**:
The ordered set of **WP Field Mappings** for one WP content type, plus an `inferredAt` timestamp. Stored under `schemas[restBase]` on the parent `WpSourceEntry` in **sources.json**. When present, drives Zod schema generation in the **WP loader file**; when absent, the loader falls back to an untyped collection. See [ADR-0017](docs/adr/0017-wp-field-mappings-in-sources-json.md).
_Avoid_: field schema, mapping schema, WP schema

**Field Namespace**:
Classifies the origin of a **WP Field Mapping**: `core` for standard WP REST fields (title, slug, date, …) and `acf` for Advanced Custom Fields plugin fields. Determines how the field is grouped in the **Fields tab** UI and how its key is resolved at fetch time.
_Avoid_: field source, field origin, field plugin

**Field Inference**:
The automatic derivation of a **WP Collection Schema** from live WP REST entries. Triggered by the "Infer from live data" button in the **Fields tab**. Calls `inferType()` over the first batch of published entries to propose a type for each field. The result is editable before saving.
_Avoid_: type detection, auto-mapping, schema discovery

**Fields tab**:
The second tab inside `WpCollectionView`, shown alongside the Browse tab. Provides the full field-mapping editor: a sidebar field list with include checkboxes, an "Infer from live data" / Save footer, and a wide detail table showing Label, WP key, Type dropdown, and Status pill per field. Changes are local until Save is clicked, which persists the **WP Collection Schema** and regenerates the **WP loader file**.
_Avoid_: mapping tab, schema tab, field editor tab