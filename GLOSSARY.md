# Atom Crafter

The domain vocabulary for the Atom Crafter Electron app — a visual Astro site builder.

## Language

**Page model**:
The in-memory tree representing the currently open Astro page: its nodes, their props, and their source spans. The authoritative mutable state of the editor session.
_Avoid_: page tree, AST, DOM

**Structure**:
The manager-rail tree of the open page. Each row is a page-model node or a pseudo layer, named the way undo history names that element.
_Avoid_: Navigator

**Label**:
The name a user gives an element in Structure, kept as the comment above it and never output to the built site. Full definition in CONTEXT.md.
_Avoid_: note, custom name

**Viewing · Editing**:
Canvas honesty chrome when the highlighted width band and the **editing breakpoint** diverge (All / custom view-modes, or drag/squeeze). Full definition in CONTEXT.md.
_Avoid_: current breakpoint, device mode

**Editing breakpoint**:
The project breakpoint style edits write to (active breakpoint, or base while a view-mode is showing). Full definition in CONTEXT.md.
_Avoid_: current breakpoint

**Responsive control indicator**:
Magenta overlay on a canvas breakpoint button when that breakpoint has its own authored values that differ from the active one; paused tiers are omitted. Distinct from blue/orange property labels (picked selector vs other/inherited). Full definition in CONTEXT.md; Style signals legend in the styles panel (#800).
_Avoid_: style-panel control dot, responsive badge

**Style surface**:
Where ordinary Styles Panel edits are written — a project stylesheet or `<style>` block. Full definition in CONTEXT.md. Prefer in user-facing copy. Hot-path code uses `StyleDoc` / `StyleSource` / `writeStyleDoc` (#799); some file/hook names still say Embed.
_Avoid_: HTML embed (product voice), third-party designer class style

**Hidden element**:
An element with `hidden` in its source, hidden on the site and the canvas. Hiding on the canvas only is a separate, temporary editing aid. Full definition in CONTEXT.md.
_Avoid_: invisible element, display none

**Element class**:
The `ace-xxxxxxxx` class the app gives an element when it is inserted; its last two characters are a check, so a hand-written class is never one. It is that element's own handle and the default target of its style edits, and its rules win over a shared class's. Full definition in CONTEXT.md.
_Avoid_: atom-uuid, atom class, element ID, default class

**Element stylesheet**:
`src/styles/elements.css`, the app-owned project stylesheet that holds every element-class rule. Copies and deletes touch only this file. Full definition in CONTEXT.md.
_Avoid_: element sheet, ID stylesheet

**Layered stylesheet**:
A stylesheet or `<style>` block whose first rule is the order line `@layer ac.reset, ac.framework, ac.theme, ac.shared;`. Style panel writes go inside its one `@layer ac.shared` block. Full definition in CONTEXT.md.
_Avoid_: layered file

**Layer upgrade**:
The previewed, ticked rewrite of an existing project's styles into layered stylesheets, applied as one undo step. Declining records `cssLayers: "declined"` in project meta. Full definition in CONTEXT.md.
_Avoid_: layer migration, auto-upgrade

**Embed**:
Legacy name for a style-surface region (stylesheet file or `<style>` node). Hot-path types are `StyleDoc` / `StyleSource` (#799); residual Embed* filenames and comments are cleaned under #802. Authors should hear **Style surface**.
_Avoid_: HTML embed (product voice)

**Compositor**:
The thin App.tsx shell (target: under 300 lines) whose sole job is to mount stores into the React tree and wire cross-store reactions. It owns no domain state of its own.
_Avoid_: App, root component, shell

**Cross-store reaction**:
A `useEffect` inside the Compositor that subscribes to one store and dispatches into another. The only permitted mechanism for inter-store communication; stores themselves never import each other.
_Avoid_: store subscriber, store effect

**HostState**:
Retired name. The hand-rolled singleton (`setHost` / `getHost` / `onHostChange`) was deleted in #713. Style panel host state now lives in `useStyleStore` (`HostData` + `HostCallbacks`), and lib code reads it through the host reader (`style-panel/lib/host-reader.ts`). `style-panel/lib/host.ts` now holds only host types and page-model utilities. See CONTEXT.md's "Style panel host".
_Avoid_: HostState (for the live concept say "style panel host")

**Undo while typing**:
An **UndoCommand** recorded while a Style panel field still has focus, including a token value field and the raw CSS view. A burst of typing is one **Undo history** row. Full definition in CONTEXT.md.
_Avoid_: native field undo, contentEditable history

**Variable chooser**:
The Style panel offer of custom properties while a value is being typed. A known type is offered only when it fits the property. An untyped custom property is still offered. Arrow-key preview patches the canvas and does not write the **style surface**. It is not an **UndoCommand**. Full definition in CONTEXT.md.
_Avoid_: variables panel, variable dot

**Fuzzy class suggestion**:
A class name found in markup or a script under `src/` or `public/`, offered while Add a selector is typed. A name that appears only in a stylesheet is not one. Full definition in CONTEXT.md.
_Avoid_: stylesheet selector, selector field, Settings class field

**Nested selector**:
A selector that uses CSS nesting, typed on the same path as **Add a selector** and stored on the **style surface**. It is not a **Selector preset**. Full definition in CONTEXT.md.
_Avoid_: Selector preset, state switch

**Marker**:
Monaco's raw diagnostic unit (`editor.IMarker`): severity, message, file URI, and position range. The authoritative source of truth for IDE diagnostics; never rendered directly.
_Avoid_: diagnostic, error, lint result

**Problem**:
The view-model projection of a Marker shown in the Problems panel: severity, message, buffer-relative file path, line, and column. The Problems panel renders Problems, not Markers.
_Avoid_: marker, diagnostic, error item

**Problems panel**:
The bottom-docked, toggleable, resizable pane in the IDE view that lists Problems grouped by buffer path.
_Avoid_: errors panel, diagnostics panel, output panel

**Diagnostic badge**:
The status-bar element that shows aggregated error and warning counts across all open buffers and toggles the Problems panel open or closed.
_Avoid_: error badge, problems indicator, status badge

**CanvasDomEngine**:
The preload-context module that runs in the canvas iframe's sub-frame. Owns hit testing, node outlines, inline text editing, layout measurement, class filtering, and motion tracking. Exposes `start()` as its lifecycle entry point and `ATOMCRAFTER_CLASSES` as the set of app-injected class names it filters from element class lists.
_Avoid_: canvas preload code, iframe logic, sub-frame
