// consumer: style-panel breakpoint dots — which project breakpoints would render the
// selected element differently from the canvas's active one. Written to the style
// store (setDifferingBreakpoints); PreviewPane draws the magenta dots from it.
import { useEffect, useMemo } from 'react'
import { resolveStyle } from './lib/resolved'
import { BREAKPOINTS, baseBreakpoint, breakpointTier, nativeContribsFor, styleContextForBreakpoint } from './lib/native-styles'
import { differingBreakpointIds } from './lib/responsive-indicator'
import { findBreakpointId } from '../../shared/breakpoints'
import { useStyleStore } from './useStyleStore'
import type { HostReader } from './lib/host-reader'
import type { EditTarget } from './useEditTarget'
import type { NativeModelState } from './useNativeModel'
import { EMPTY_RULE_MODEL } from './useEmbedScan'
import type { SelectorChoice } from './useSelectorChoice'
import type { StyleContexts } from './useStyleContexts'
import type { ResolvedStyleState } from './useResolvedStyle'
import type { EmbedSource } from './useEmbedSource'

export function useBreakpointDots({ reader, choice, target, native, contexts, style, source }: {
  reader: HostReader
  choice: SelectorChoice
  target: EditTarget
  native: NativeModelState
  contexts: StyleContexts
  style: ResolvedStyleState
  source: EmbedSource
}) {
  const { model, activeSelector } = choice
  const { stateKey } = target
  const { nativeModel } = native
  const { allContextKeys } = contexts
  const { effectiveSource, selectedNativeIndex } = style
  const { selectedEmbedKey } = source
  // Canvas breakpoint buttons (#213): which other project breakpoints would
  // render this element differently than the active canvas breakpoint.
  const activeBreakpoint = reader.getState().activeBreakpoint
  const breakpointResolved = useMemo(() => (
    BREAKPOINTS.map((bp) => {
      const ctx = styleContextForBreakpoint(bp, allContextKeys)
      const contribs = nativeContribsFor(nativeModel, ctx, stateKey)
      return {
        id: bp.id,
        style: resolveStyle(
          model ?? EMPTY_RULE_MODEL,
          ctx.embedAtContext ?? ' native-only',
          activeSelector,
          {
            source: effectiveSource,
            contribs,
            selectedIndex: selectedNativeIndex,
            selectedEmbedKey,
            currentTier: breakpointTier(bp.id),
          },
        ),
      }
    })
  ), [model, nativeModel, allContextKeys, activeSelector, effectiveSource, selectedNativeIndex, selectedEmbedKey, stateKey])
  useEffect(() => {
    const viewedId = findBreakpointId(BREAKPOINTS, activeBreakpoint) ?? baseBreakpoint().id
    const ids = differingBreakpointIds(viewedId, breakpointResolved)
    // The store ignores a write that names the same set.
    useStyleStore.getState().setDifferingBreakpoints(ids)
  }, [breakpointResolved, activeBreakpoint])
}
