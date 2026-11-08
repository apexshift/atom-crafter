# ADR-0010 — Replace HostState with useStyleStore

**Status:** Accepted
**Date:** 2026-10-08
**Ticket:** #498

---

## Context

`src/style-panel/lib/host.ts` held a module-level singleton object (`const state`) that `StylePanel.tsx` wrote into (via `setHost()`) and that EmbedEditor and its lib layer read from (via `getHost()` / `onHostChange()`). The singleton:

- Bypassed React's render cycle — timing was unpredictable
- Made the App↔StylePanel interface invisible at the type level
- Could not be inspected in React DevTools
- Could not be tested in isolation without mounting the full component tree
- Had a custom hand-rolled pub/sub mechanism that was effectively reimplementing what Zustand already provides

---

## Decision

Replace the module-level singleton with a Zustand store: `src/style-panel/useStyleStore.ts`.

**Store shape (two slices):**

| Slice | Fields | Written by |
|---|---|---|
| Host data | `projectPath`, `nodes`, `selectedId`, `device`, `files`, `astroFiles`, `openFilePath`, `historyTick`, `renderedClasses`, `projectClasses`, `differingBreakpoints` | StylePanel, VariablesView, EmbedEditor (`differingBreakpoints` only) |
| Host callbacks | `writeStyleNode`, `selectNode`, `addClass`, `onSpacingHover`, `pathOf`, `recordUndo` | StylePanel |

`setHostData(patch)` merges the patch and only triggers subscribers when at least one field reference actually changes — preserving the no-op coalescing the old `setHost()` had, so `StylePanel` can call it every render cheaply.

`setDifferingBreakpoints(ids)` does the same equality check before updating — `EmbedEditor` calls it on every `breakpointResolved` recompute.

---

## Migration approach

**Writers updated in this PR:**
- `StylePanel.tsx` → calls `useStyleStore.getState().setHostData(hostPatch)` directly
- `VariablesView.tsx` → calls `useStyleStore.getState().setHostData({ projectPath })` directly

**Readers kept via compatibility wrappers in `host.ts`:**
- `setHost()` → delegates to `useStyleStore.getState().setHostData(patch)`
- `getHost()` → returns `useStyleStore.getState() as HostState`
- `onHostChange(fn)` → subscribes to the store via a microtask-coalesced wrapper

The wrappers preserve the exact async notification contract that `lib/` callers depend on (subscribers fire on a microtask, never during another component's render). EmbedEditor, `embed-sources.ts`, `computed-color.ts`, `computed-style.ts`, and `gap-hover.ts` migrate off the wrappers when `StylePanelContext` is extracted in #499.

---

## Consequences

**Benefits:**
- Module-level singleton is gone — Zustand is the source of truth
- Store state is visible in React DevTools (Zustand devtools extension)
- Store can be tested in isolation: call `useStyleStore.getState().setHostData(...)`, assert state
- `differingBreakpoints` write-back from EmbedEditor has a typed, explicit API (`setDifferingBreakpoints`)
- `StylePanel` and `VariablesView` write to an explicit, named action rather than an untyped `patch`

**Constraints:**
- `StylePanel` still calls `setHostData` during its render (synchronous write, same as before), required so EmbedEditor sees the host data before its children's effects run
- `onHostChange` wrapper fires async (microtask) to prevent subscriber callbacks from running while a parent component is rendering — this must be preserved until EmbedEditor migrates to direct store subscriptions

---

## Addendum (#709, Phase C) — host reader seam

Lib code no longer calls the wrappers. It is handed a **host reader**,
`{ getState, subscribe }` (`lib/host-reader.ts`):

- Plain lib functions (`embed-sources.ts`) take the reader as their first argument.
- Lib React hooks (`computed-style.ts`, `computed-color.ts`, `gap-hover.ts`) and
  panel components read it from `HostReaderContext` via `useHostReader()`.
- `styleStoreReader` (`src/style-panel/styleStoreReader.ts`) is the production
  adapter and the only module binding the seam to `useStyleStore`. Its `subscribe`
  keeps the microtask-coalesced contract above, since `StylePanel` still writes during
  render.
- Tests pass a fake reader (`test/helpers/fakeHostReader.ts`) as an argument or
  through `HostReaderContext.Provider`.

**Why the context defaults to the store rather than throwing** (unlike ADR-0011's
`useStylePanelContext` guard): colour swatches render outside the style panel
(Variables, framework colours) with no provider above them, and must still resolve
against the live selection. A throwing guard would need a provider at every such
mount for no behavioural gain; the default is the same reader the panel would
provide.
