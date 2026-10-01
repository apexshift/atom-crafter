# Follow-ups

Deferred decisions: deliberately out of an effort's immediate scope, worth
revisiting if actually asked for. Not fog (the question is already sharp),
not out of scope (not ruled out) — just not worth building yet.

## Light/dark — `nativeTheme` IPC override

From the light/dark wayfinding effort. The app currently uses a CSS `@media (prefers-color-scheme: light)` approach — zero JS infrastructure, the renderer picks it up automatically.

If anything in the app ever needs JS-side theme awareness (e.g. canvas tools that paint outside CSS, or a future in-app override toggle), switch to `nativeTheme` via IPC: main process listens to `nativeTheme.on('updated')`, sends the value to the renderer, renderer sets `data-theme` on `<html>`.

Revisit if a canvas tool needs theme-aware colours, or if an in-app manual override is requested.

## VSCode-style user theming

From the design system wayfinding effort. The three-tier architecture (primitive → semantic → component) was chosen specifically because it enables VSCode-style user theming: theme authors override component-layer tokens to reskin any surface independently (e.g. sidebar a different shade from the toolbar) without touching semantic or primitive values.

When this is built, the component token layer is the public API for themes — document it as such. The primitive and semantic layers are internal; themes should not reference them directly.

Revisit when a theming UI or a theme file format is specced. The component token layer just needs to be stable and fully documented first.

## Responsive control indicator — display-mode configurability

From [Breakpoint versatility: project-owned breakpoints + compiled style
engine](https://github.com/apexshift/atom-crafter/issues/193), ticket
[Responsive control indicator](https://github.com/apexshift/atom-crafter/issues/207).

Bricks ships four configurable display modes for its responsive control
indicator (any value set / non-base differs / all controls / off), and puts
the dot on style-panel property controls. AtomCrafter ships one fixed default on
the canvas breakpoint buttons — the overlay shows when that breakpoint would
render the selected element differently than the active breakpoint ("differs
from here") — with no settings surface to change that.

Revisit if users actually ask for the other modes, or for a per-property
dot on the style panel.

## Tour step body — Markdown renderer

From the UI Tour wayfinding effort (#401). `TourStep.body` is a plain string.
The six orientation tours need no formatting beyond what a plain sentence provides.

If a future tour step needs inline emphasis (e.g. **⌘E**) or a link, swap the
engine's renderer from a plain text node to a Markdown renderer — the data
contract stays identical (`body` remains a `string`).

Revisit if a tour step genuinely needs inline formatting that plain text can't express.

## Central command registry

From the panel architecture overhaul (#416). The codebase has a `matcher` utility and `commandId` convention that forms a partial command registry — `matchEvent(e, appMode)` maps keyboard events to command ID strings, and components listen for them individually via `window.addEventListener('keydown', ...)`.

The full pattern (VS Code, Linear, Figma) centralises this: commands are registered globally with their handlers via a `useCommands` hook, and components declare only a `commandId` for tooltip/display purposes — they never touch keyboard events directly. The shortcut system calls the handler; the component responds.

```ts
useCommands({
  togglePagesPanel: () => store.toggleView('manager', 'pages'),
  toggleNavigatorPanel: () => store.toggleView('manager', 'navigator'),
})
```

The `commandId` convention already in place means the migration path will be clean — every button already names its command.

Revisit once the panel architecture overhaul (#416) has landed. The `Panel.Rail` auto-wires shortcuts from commandIds as an interim step; the registry replaces that wiring without changing any call sites.
