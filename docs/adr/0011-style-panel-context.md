# ADR-0011 — StylePanelContext: extract EmbedEditor UI-local state into React context

**Status:** Accepted
**Date:** 2026-10-08
**Ticket:** #499

---

## Context

`EmbedEditor.tsx` (4,734 lines) managed EmbedEditor's ephemeral UI state and threaded a
fixed set of props — `read`, `busy`, `setProp`, `clearProp`, `liveSetProp`, `onProvenance`,
`onSelectSelector` — through `StyleCard` into every section component. Each new section
extended the prop surface, making extraction progressively harder.

This is the layer below `useStyleStore`: the store owns host data written from outside the
panel (nodes, files, breakpoints); this layer owns the panel's own in-flight state that
doesn't survive unmounts and isn't visible outside the panel.

---

## Decision

Extract EmbedEditor's ephemeral UI-local state into a React context:
`src/style-panel/StylePanelContext.tsx`.

**Context value shape:**

| Field | Type | Description |
|---|---|---|
| `read` | `(prop) => ResolvedProp \| undefined` | Read resolved style for prop |
| `busy` | `boolean` | A save is in-flight — controls disabled |
| `setProp` | `(prop, value, important) => void` | Commit a declaration |
| `clearProp` | `(prop \| prop[]) => void` | Remove a declaration |
| `liveSetProp` | `(prop, value \| null, important) => void` | Live-preview a value |
| `onProvenance` | `(prop, rect) => void` | Open provenance popover |
| `onSelectSelector` | `(selector, prop?) => void` | Jump to a selector |
| `activeSelector` | `string` | Currently-edited selector |
| `sourceSel` | `string \| null` | User's chosen embed key (null = default) |
| `currentBreakpoint` | `BreakpointId` | Active breakpoint |
| `effectiveSource` | `SourceKey` | `'native'` or `'embed'` |
| `embedList` | `StyleDoc[]` | All loaded style documents (stylesheet / style-block regions) |

**Provider:** `StyleCard` (inside EmbedEditor) provides the context after computing `read`
from `resolved.props` and `openProvenance` from local state. `StyleCard` also receives the
additional fields (`sourceSel`, `currentBreakpoint`, `effectiveSource`, `embedList`) as
props from the main `EmbedEditor` function.

**Hook:** `useStylePanelContext()` — throws if called outside the provider, so missing-provider
bugs surface immediately at runtime.

**Section migration pattern:** each section removes its `props: Props` parameter and begins with:
```tsx
const props: Props = useStylePanelContext()
```
Since `StylePanelContextValue` is a structural supertype of each section's local `Props`,
the assignment is valid and existing `{...props}` spreads to internal sub-components continue
to work without further changes.

---

## `useStylePanelContext` hook vs raw context

The hook is chosen over a direct `useContext(StylePanelContext)` import because:
- The `null` check gives a clear runtime error instead of silent `undefined` access
- The import surface is one name (`useStylePanelContext`) rather than two (`useContext` + `StylePanelContext`)
- The guard documents the contract: this value only exists inside the provider

---

## Path to EmbedEditor under 400 lines

The context is a prerequisite for further extraction. With sections reading from context,
the remaining large chunks of EmbedEditor.tsx can be extracted in subsequent passes:

1. **Extract `StyleCard`** to `StyleCard.tsx` (~400 lines removed from EmbedEditor)
2. **Extract `SelectorPicker`** to `SelectorPicker.tsx` (~250 lines; already exported)
3. **Extract `ProvenancePopover`** and query forms to their own files (~200 lines)
4. **Extract layout row components** (`DirectionRow`, `AlignRow`, `LayoutModeSections`) to a
   `LayoutSection.tsx` (~200 lines)
5. **Extract scan + callback logic** from the main `EmbedEditor` function into custom hooks
   (`useScanState`, `useSelectorState`, `useWriteOps`) — the remaining ~1500 lines

Steps 1–4 do not require further design decisions; they are pure mechanical extractions
made safe by the context contract established in this ADR.

---

## Consequences

**Benefits:**
- Sections have zero prop drilling — the `Props` interface is now implementation-private
- New sections can be written as zero-prop components and still have full access to the
  panel's state and write operations
- `EmbedEditor` is ~60 lines shorter (section call sites simplified); `StyleCard` and
  sections are unchanged in behaviour

**Constraints:**
- Sections must be rendered inside `StylePanelContext.Provider` (enforced by the hook guard)
- Context re-provides on every `StyleCard` render because `read` is a new closure each render;
  this is intentional — `resolved` changes cause a re-render regardless

---

## Addendum (#710, Phase C) — host callbacks travel with the host reader

The Phase C spec (#687) said host callbacks (`addClass`, `writeStyleNode`,
`recordUndo`, `selectNode`, `pathOf`, `onSpacingHover`) would live in this context.
They don't. They come through the host reader (ADR-0010 addendum, #709), beside host
data: `reader.getState().addClass`.

**Why:** the context is provided by `StyleCard`, inside `EmbedEditor`, so `EmbedEditor`
can't read it, and `EmbedEditor` is what calls `addClass`. The lib modules that call the
other callbacks (`embed-sources`, `gap-hover`, `computed-style`) already take a reader.
Copying the callbacks into this context too would give them two routes in. The store
keeps callbacks apart from data: `setHostCallbacks` writes without notifying
subscribers, so a new function identity never reads as a data change.

**So this context stays as decided above:** the panel's own in-flight UI state and
write operations. Host data and host callbacks come from the store, read through the
host reader.
