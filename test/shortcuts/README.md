# test/shortcuts/

These tests lock shortcut matching, the command palette, and the rule that an app-wide keydown listener declares its binding. The modules are `src/shortcuts/`. The command list is `shared/shortcuts/registry.ts`. This folder does not own the Electron menu accelerators.

## What these tests lock

- `matcher.test.ts` locks `matchEvent` and `commandIsActive` in `src/shortcuts/matcher.ts`. Letter match is case-insensitive. An Alt accelerator matches `e.code`, not the rewritten `e.key`. Extra modifiers do not satisfy a shorter accelerator. Scope terms decline inside a text field, the code editor, or an activatable control, and they follow preview, code dock, code fullscreen, drilled-in, CMS, and modal. A dialog is modal only with `aria-modal`. Escape prefers preview, then code fullscreen, then drilled-in, and deselects when none of those apply. `devOnly` commands resolve only when `DEV` is true. Dock toggles resolve inside a text field.
- `focus-context.test.ts` locks `isInTextField`, `isInCodeEditor`, and `isOnActivatable` in `src/shortcuts/focus-context.ts`. An input, textarea, select, and contenteditable region are text fields. A `contenteditable="false"` island is not. The code editor is its container and descendants. A button, a link, and `role="button"` are activatable. `document`, `window`, and `null` answer false.
- `accelerator-parts.test.ts` locks `acceleratorParts` in `src/shortcuts/acceleratorParts.ts`. On macOS, CmdOrCtrl and Cmd render as ⌘, Ctrl as ⌃, Alt as ⌥, and Shift as ⇧. On Windows and Linux, CmdOrCtrl renders as Ctrl. Modifier order is normalised so Shift and CmdOrCtrl produce the same parts either way around. An unrecognised token throws.
- `accelerator-drift.test.ts` locks five migrated files against hand-written accelerator text. `src/ui/Panel.tsx`, `src/panels/PreviewPane.tsx`, `src/App.tsx`, `src/panels/CodeDock.tsx`, and `src/panels/TerminalDock.tsx` must not contain Mac modifier glyphs, `Ctrl+`, or a parenthesised named key, outside comments.
- `declaration-lint.test.ts` locks `scanDeclarations` in `src/shortcuts/declarationLint.ts`. An unmarked `keydown` on `window` or `document` is reported. A marker with a reason is accepted. An element-bound listener, a `keyup`, an `onKeyDown` prop, and a removed listener are ignored. Each registration needs its own marker.
- `declaration-sweep.test.ts` runs that scan on the real `src/` and `electron/` trees. Every app-wide keydown listener declares its binding, and the walk reaches both trees.
- `command-palette.test.tsx` locks `src/shortcuts/CommandPalette.tsx`. The dialog lists commands. Typing filters them. Escape and a backdrop click close it. Enter invokes the highlighted command and closes the palette. ArrowDown moves the highlight.
- `shortcut-tooltip.test.tsx` locks `src/shortcuts/ShortcutTooltip.tsx`. An unknown command id throws. Hover shows the label and key chips after the open delay, and the description after a further dwell. Focus opens with the description already present. A label override replaces the label and leaves the keycap from the registry. Re-entering inside the warm-up window skips the delay.
- `shortcuts-panel.test.ts` locks `filterShortcuts` in `src/shortcuts/shortcutRows.ts` against `SHORTCUTS` and `CATEGORIES` in `shared/shortcuts/registry.ts`. Commands stay in category order. `devOnly` commands hide when `isDev` is false. A filter matches label, description, and accelerator tokens without reranking. An empty category renders nothing. `focusSelectorField` has a registered handler.

## How it relates to neighbors

`src/shortcuts/commandRegistry.ts` is what the palette invokes and what `focusSelectorField` must be registered in. The drift scan is allowlisted to the five files above. Other `title` attributes are outside it.
