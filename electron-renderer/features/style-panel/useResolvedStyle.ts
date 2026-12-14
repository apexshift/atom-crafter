// consumer: style-panel resolved style — the cascade for the edit target in the
// current context, and which layer (native class style or embed) an edit lands in.
import { useMemo } from 'react'
import { resolveStyle, type SourceKey } from './lib/resolved'
import { breakpointTier, nativeContribsFor, selectedNativeIndexFor } from './lib/native-styles'
import { hostBreakpointDefs } from './lib/host-breakpoint-defs'
import { nativeStylingAvailable } from './lib/embed-sources'
import { useStyleStore } from './useStyleStore'
import type { EditTarget } from './useEditTarget'
import type { NativeModelState } from './useNativeModel'
import { EMPTY_RULE_MODEL } from './useEmbedScan'
import type { SelectorChoice } from './useSelectorChoice'
import type { StyleContexts } from './useStyleContexts'
import type { StyleSourceState } from './useEmbedSource'

export function useResolvedStyle({ choice, target, native, contexts, source }: {
  choice: SelectorChoice
  target: EditTarget
  native: NativeModelState
  contexts: StyleContexts
  source: StyleSourceState
}) {
  const { model, activeSelector, viewSelector } = choice
  const { selectedTokens, stateKey, activeNest } = target
  const { nativeModel } = native
  const { currentContext } = contexts
  const { selectedEmbedKey } = source
  const breakpoints = useStyleStore((s) => s.breakpoints)
  const defs = useMemo(() => hostBreakpointDefs({ breakpoints }), [breakpoints])
  // Which native class style the picked class tokens map to (if any), whether the
  // Native layer is available, and the layer actually in effect (Native falls back
  // to Embed for the tag / attributes / complex selectors that have no class Style).
  const nativeIndex = useMemo(() => selectedNativeIndexFor(nativeModel, selectedTokens), [nativeModel, selectedTokens])
  const nativeAvailable = nativeIndex != null
  // A single class with no class Style yet (e.g. one that exists only as a combo,
  // like `is-2`) can still be edited natively — we create its base class on the
  // first edit. `creatableClass` is that class's display name.
  const creatableClass = useMemo<string | null>(() => {
    if (nativeIndex != null || selectedTokens.length !== 1) return null
    const token = selectedTokens[0]
    return token.startsWith('class:') ? token.slice('class:'.length) : null
  }, [nativeIndex, selectedTokens])
  // …but only when a native styling system exists. Without one (a plain CSS
  // project) every property is authored into the stylesheet instead, or the
  // first edit on an unstyled class would route to a native write that cannot
  // happen and fail silently.
  const canNative = nativeStylingAvailable() && (nativeAvailable || creatableClass != null)
  // the editor's native style system only supports its own breakpoints (Base/Tablet/…)
  // and interaction states — NOT a custom `@media`/`@container` the user added (those
  // have no `breakpoint`). Editing in a custom query must go to the embed, or the
  // native write silently lands on Base instead of the query.
  const nativeContextOk = currentContext.breakpoint != null
  // Native is the primary layer whenever the selection can carry a class Style AND the
  // context is native-capable; otherwise (tag / attribute / complex selector, or a
  // custom query) the embed is the only target.
  const effectiveSource: SourceKey = canNative && nativeContextOk ? 'native' : 'embed'
  const selectedNativeIndex = canNative && nativeContextOk ? nativeIndex : null
  // Native contributions for the current context + state, folded into the model.
  const nativeContribs = useMemo(
    () => nativeContribsFor(nativeModel, currentContext, stateKey, defs),
    [nativeModel, currentContext, stateKey, defs],
  )
  const resolved = useMemo(
    () => resolveStyle(
      model ?? EMPTY_RULE_MODEL,
      currentContext.embedAtContext ?? ' native-only',
      activeSelector,
      {
        source: effectiveSource,
        contribs: nativeContribs,
        selectedIndex: selectedNativeIndex,
        selectedEmbedKey,
        currentTier: currentContext.breakpoint ? breakpointTier(currentContext.breakpoint, defs) : undefined,
      },
      activeNest,
      viewSelector,
    ),
    [model, currentContext, activeSelector, effectiveSource, nativeContribs, selectedNativeIndex, selectedEmbedKey, defs, activeNest, viewSelector],
  )

  return { resolved, effectiveSource, selectedNativeIndex, nativeContextOk, canNative, creatableClass }
}

export type ResolvedStyleState = ReturnType<typeof useResolvedStyle>
