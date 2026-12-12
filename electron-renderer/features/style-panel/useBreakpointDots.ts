// consumer: style-panel breakpoint dots — which project breakpoints would render the
// selected element differently from the canvas's active one. Written to the style
// store (setDifferingBreakpoints); PreviewPane draws the magenta dots from it.
import { useMemo } from 'react'
import { useExternalSync } from '../../framework'
import { resolveStyle } from './lib/resolved'
import { baseBreakpoint, breakpointTier, nativeContribsFor, styleContextForBreakpoint } from './lib/native-styles'
import { hostBreakpointDefs } from './lib/host-breakpoint-defs'
import { differingBreakpointIds, differingPropertyNames } from './lib/responsive-indicator'
import { findBreakpointId } from '../../../shared/breakpoints'
import { useStyleStore } from './useStyleStore'
import type { HostReader } from './lib/host-reader'
import type { EditTarget } from './useEditTarget'
import type { NativeModelState } from './useNativeModel'
import { EMPTY_RULE_MODEL } from './useEmbedScan'
import type { SelectorChoice } from './useSelectorChoice'
import type { StyleContexts } from './useStyleContexts'
import type { ResolvedStyleState } from './useResolvedStyle'
import type { StyleSourceState } from './useEmbedSource'

export function useBreakpointDots({ reader, choice, target, native, contexts, style, source }: {
  reader: HostReader
  choice: SelectorChoice
  target: EditTarget
  native: NativeModelState
  contexts: StyleContexts
  style: ResolvedStyleState
  source: StyleSourceState
}) {
  const { model, activeSelector } = choice
  const { stateKey, activeNest } = target
  const { nativeModel } = native
  const { allContextKeys } = contexts
  const { effectiveSource, selectedNativeIndex } = style
  const { selectedEmbedKey } = source
  // Canvas breakpoint buttons (#213): which other project breakpoints would
  // render this element differently than the active canvas breakpoint.
  const activeBreakpoint = reader.getState().activeBreakpoint
  const breakpoints = useStyleStore((s) => s.breakpoints)
  const defs = useMemo(() => hostBreakpointDefs({ breakpoints }), [breakpoints])
  const breakpointResolved = useMemo(() => (
    defs.map((bp) => {
      const ctx = styleContextForBreakpoint(bp, defs, allContextKeys)
      const contribs = nativeContribsFor(nativeModel, ctx, stateKey, defs)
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
            currentTier: breakpointTier(bp.id, defs),
          },
          activeNest,
        ),
      }
    })
  ), [defs, model, nativeModel, allContextKeys, activeSelector, activeNest, effectiveSource, selectedNativeIndex, selectedEmbedKey, stateKey])
  useExternalSync(() => {
    const viewedId = findBreakpointId(defs, activeBreakpoint) ?? baseBreakpoint(defs).id
    const pausedIds = defs.filter((bp) => bp.paused).map((bp) => bp.id)
    const ids = differingBreakpointIds(viewedId, breakpointResolved, { pausedIds })
    const props = differingPropertyNames(viewedId, breakpointResolved, { pausedIds })
    // The store ignores a write that names the same set.
    useStyleStore.getState().setDifferingBreakpoints(ids)
    useStyleStore.getState().setDifferingProperties(props)
  }, [defs, breakpointResolved, activeBreakpoint])
}
