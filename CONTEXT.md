# Stacki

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

**Global shortcut**:
A key binding that belongs to the app as a whole and is therefore registry
material. Contrast **widget-local** handling — Enter/Escape/arrows scoped to one
control — which is an ambient UI convention, is not a command, and never appears
in the registry, the shortcuts panel, or a shortcut tooltip.
_Avoid_: app shortcut, system shortcut (means something else — an OS-level binding)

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
**HelpPopover**, which is explanatory prose opened by an explicit click and is
not driven by the registry.
_Avoid_: title (the native `title` attribute is what it replaces), hint, popover
