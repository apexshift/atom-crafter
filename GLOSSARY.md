# Atom Crafter

The domain vocabulary for the Atom Crafter Electron app — a visual Astro site builder.

## Language

**Page model**:
The in-memory tree representing the currently open Astro page: its nodes, their props, and their source spans. The authoritative mutable state of the editor session.
_Avoid_: page tree, AST, DOM

**Structure**:
The manager-rail tree of the open page. Each row is a page-model node or a pseudo layer, named the way undo history names that element.
_Avoid_: Navigator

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
