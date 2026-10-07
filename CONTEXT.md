# AtomCrafter

A visual builder for Astro projects — an Electron app whose renderer edits pages,
components and styles against a live preview. This glossary fixes the words the
codebase and its issues use, so the same concept isn't called three things.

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
`// global-shortcut:` or `// widget-local:` with a reason — or, in `electron/` only,
`// key-relay:`, for the one listener that declares no binding at all. It asks the source
to declare itself rather than inferring: it never reads a handler body, and an undeclared
listener is a failure, as is a `key-relay:` marker under `src/**`, where every listener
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
which file it lives in. `src/ui/PanelRail.jsx` registers on `window` from inside one
component and its seven panel toggles are commands; `src/style-panel/ColorPicker.tsx`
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
(`atomcrafter.breakpoints.json`), same as any other project setting. Exactly one breakpoint
is flagged **base** — unqualified, no media query — and every other breakpoint
cascades from it; any breakpoint can be base, not only the widest. A non-base
breakpoint may be **paused**: its authored values stay in the compiled style model,
but its `@media` block is skipped on regenerate until it is unpaused.

The codebase calls this a *device* (`DEVICES`, `selectDevice`, `.device-btns`), and that
word is **not** the one to use, in deliberate exception to the rule that the app's own
vocabulary wins. Showing every width at once is not a device, so the "all" choice has
to be described as something other than what the others are; *breakpoint* covers all of
them, and matches the CSS bands the choices actually are. Distinct from the **active
breakpoint**, the canvas's own state, and from the **canvas**, the region of the UI,
whatever breakpoint it's showing. See
[Breakpoint versatility](https://github.com/apexshift/atom-crafter/issues/193).
_Avoid_: device, viewport, screen size, canvas (the region, not the width)

**Active breakpoint**:
Which of the project's breakpoints the editing canvas is currently rendering, or "All"
— a canvas view mode showing every breakpoint at once, not a breakpoint in its own
right. The canvas's own state, not the project's: switching it changes what the editor
shows, never what is written to disk. Distinct from **breakpoint**, the project-owned
definition it's displaying one of.
_Avoid_: device, current breakpoint (ambiguous with which breakpoint is base)

**Responsive control indicator**:
The magenta overlay on a canvas **breakpoint** button — those buttons are icon-only, so
the dot sits over the control rather than beside a text label — marking that this
breakpoint has its **own authored** values that differ from the **active breakpoint**
("differs from here"). Narrower breakpoints that only inherit via the cascade do not
get a dot. A convenience cue, not a value: clicking the button still switches the
canvas to that breakpoint. Distinct from the style panel's blue/orange property-label
coloring, which answers a different question (does the *picked selector* set this,
versus the cascade winner).
_Avoid_: style-panel control dot, responsive badge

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

**Widget catalogue**:
The dev-only view that lists every widget so a developer can find one before building
another. Distinct from the shortcut **registry**, which lists commands and ships in the app.
_Avoid_: component registry, component library, storybook, gallery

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

### Styles panel

**Embed**:
A CSS source the styles panel can read from and write to. Three origins exist:
- **File embed** — a linked `.css` file (`origin.kind: 'file'`, key prefix `file:`)
- **Astro embed** — another component file's `<style is:global>` blocks (`origin.kind: 'astro'`, key prefix `astro:`)
- **Node embed** — an inline `<style>` or `<style is:global>` element within the currently-open file's AST (`origin.kind: 'node'`, key prefix `node:`)

Each embed has a unique **embed key**, a human-readable label, and a `fromComponent` flag (true when it belongs to a different Astro component, not the open file).
_Avoid_: stylesheet (too broad — a node embed is not a file), CSS file (excludes node embeds), style block (reserve for node embed specifically)

**Embed key**:
The stable string identifier of an **embed**, combining kind and address: `file:<path>`, `astro:<path>`, or `node:<nodeId>`. Used across the panel to address a CSS source without passing the full object.

**Node embed**:
An inline `<style>` or `<style is:global>` element in the currently-open file's AST — an **embed** with `origin.kind: 'node'`. "Style block" is an acceptable synonym when the origin is clear from context.

**Component embed**:
An **embed** with `fromComponent: true` — a CSS source that belongs to an Astro component other than the currently-open file. Grouped separately in the write-target dropdown.

**Home embed**:
The **embed** that currently holds the CSS rule for the active selector (`selectedRule.embedKey`). When known, the write-target dropdown auto-syncs to it. A **fresh selector** has no home embed.

**Fresh selector**:
A CSS selector that has no existing rule in any **embed**. Because there is no **home embed** to auto-sync to, the write-target dropdown falls back to whichever embed is first in cascade order.

**Write target**:
The **embed** chosen in the "Add custom styles in:" dropdown — the destination for new CSS declarations. The codebase names this `sourceSel` / `sourceOptions`; the UI label calls it "source". For a **fresh selector** the write target determines which file receives the new rule.
_Avoid_: source (ambiguous — reads as the origin of existing styles, not the destination for new ones)

**In-component context**:
The editing state when the user has drilled into a component instance on the canvas. The write target is pinned to that component's own **embed** and the dropdown is not user-adjustable.
_Avoid_: drilled-in (that term names the app mode, not the style-panel consequence)