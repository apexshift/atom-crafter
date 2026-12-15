// consumer: style-panel edit target — what the panel is editing: the picked selector
// (token chips or a typed/picked selector), the query context and the interaction
// state. State only; the hooks that pick and default it read and write it here.
import { useCallback, useRef, useState } from 'react'
import type { ChipHome } from './lib/element-tokens'
import type { ContextKey, StateKey, StyleContext } from './lib/resolved'
import type { NestStep } from './lib/css'

export function useEditTarget() {
  // The tokens (tag / classes / attrs) chosen in the header ClassPicker, defaulted
  // to the element's classes and re-defaulted when the selected element changes.
  const [selectedTokens, setSelectedTokens] = useState<string[]>([])
  const [chipHome, setChipHome] = useState<ChipHome>('element')
  const [elementState, setElementState] = useState<StateKey>('')
  const tokenIdentityRef = useRef('')
  // Set when the element just changed, so once the model is ready we can upgrade the
  // raw all-classes default to the strongest selector actually STYLED in the current
  // context (cleared as soon as it's applied, or when the user picks something).
  const pendingDefaultRef = useRef(false)
  // The token names the default effect just picked (its raw default) — read by the
  // smart-default effect to check if that default is styled (can't read state there:
  // it hasn't re-rendered yet in the same commit).
  const defaultTokensRef = useRef<string[]>([])
  // The full selector currently being edited when it's picked from the matched-
  // selector chip list (or typed in) rather than composed from the token chips —
  // e.g. `.test:hover`, `.parent.is-active .test`, `:first-child`. Null → the
  // active selector is the token-composed one. `activeSelector` folds the two.
  const [selectedSelectorText, setSelectedSelectorText] = useState<string | null>(null)
  // The chosen style context (Base / a query) and interaction state (:hover, …).
  // stateKey follows the active selector's own pseudo-classes (see the selection
  // handlers) so native reads/writes target the right (breakpoint, pseudo).
  const [context, setContext] = useState<ContextKey>('')
  // The selected context's full object, remembered so the query stays selected when
  // the element changes (re-injected into the rebuilt list if the new element lacks it).
  const stickyContextRef = useRef<StyleContext | null>(null)
  const [stateKey, setStateKey] = useState<StateKey>('')
  // The selector the user is editing, read at write time by the split-on-edit
  // helpers (they run inside memoized handlers that would otherwise capture a
  // stale value). Synced from `activeSelector` once it's computed below.
  const activeSelectorRef = useRef('')
  // Queries typed into the add-selector field that may not exist in an embed yet —
  // kept so they're selectable in the dropdown until the rule is created.
  const [typedContexts, setTypedContexts] = useState<string[]>([])
  // The nest path of the selector being edited. A nested selector's identity is
  // this path, kept for later edits. Null for a flat selector or a preset.
  const [activeNest, setActiveNest] = useState<NestStep[] | null>(null)
  // The nesting path from a typed selector (`.hero { @container { .title } }`), so
  // the edit writes NESTED source into the style surface rather than a flat selector.
  const typedPathRef = useRef<{ selector: string; ctx: string; path: NestStep[] } | null>(null)

  // A new element must not inherit the previous one's picked selector. Called the
  // moment the SELECTED ELEMENT changes (not when its token signature does — those
  // can collide across elements); the tokens effect then re-defaults it, even if the
  // new element shares the old one's token signature (both classless divs, …).
  const resetEditTarget = useCallback(() => {
    setSelectedSelectorText(null)
    setSelectedTokens([])
    setChipHome('element')
    setElementState('')
    setStateKey('')
    setActiveNest(null)
    typedPathRef.current = null
    tokenIdentityRef.current = ''
    pendingDefaultRef.current = true
  }, [])

  return {
    selectedTokens, setSelectedTokens, chipHome, setChipHome, elementState, setElementState,
    tokenIdentityRef, pendingDefaultRef, defaultTokensRef,
    selectedSelectorText, setSelectedSelectorText, context, setContext, stickyContextRef,
    stateKey, setStateKey, activeSelectorRef, typedContexts, setTypedContexts, typedPathRef,
    activeNest, setActiveNest,
    resetEditTarget,
  }
}

export type EditTarget = ReturnType<typeof useEditTarget>
