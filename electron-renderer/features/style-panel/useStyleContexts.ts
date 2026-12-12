// consumer: style-panel style contexts — the query/breakpoint contexts the element can
// be edited in (Base, breakpoints, the queries its stylesheets use), the current one,
// and following the canvas's breakpoint buttons.
import { useCallback, useMemo, useState } from 'react'
import { useSubscription } from '../../framework'
import { indexContexts, selectorsMatch, type ContextInfo, type ContextKey, type StyleContext } from './lib/resolved'
import { baseBreakpoint, buildStyleContexts, nativeHasValues, panelContextKeyForBreakpoint } from './lib/native-styles'
import { hostBreakpointDefs } from './lib/host-breakpoint-defs'
import { listAtRuleBlocks } from './lib/css'
import { getEditingBreakpoint, hostCanvasApi, type StyleDoc } from './lib/embed-sources'
import type { BreakpointId } from './lib/types'
import { findBreakpointId } from '../../../shared/breakpoints'
import { isGlobalSelector } from './SelectorPicker'
import type { HostReader } from './lib/host-reader'
import type { EditTarget } from './useEditTarget'
import type { NativeModelState } from './useNativeModel'
import { type StyleScanState, EMPTY_RULE_MODEL } from './useEmbedScan'
import type { SelectorChoice } from './useSelectorChoice'
import { styledSelectorsFor } from './useSelectorChips'
import type { StyleSourceState } from './useEmbedSource'
import type { Dispatch, SetStateAction } from 'react'
import { useStyleStore } from './useStyleStore'

// The editing breakpoint: the canvas's active breakpoint, or base while a
// breakpoint view-mode shows. Canvas breakpoint buttons are the editing
// context, so the panel follows them.
export function useEditingBreakpoint(reader: HostReader, setContext: Dispatch<SetStateAction<ContextKey>>): BreakpointId {
  const defs = hostBreakpointDefs(reader.getState())
  const [editingBreakpoint, setEditingBreakpoint] = useState<BreakpointId>(() => baseBreakpoint(defs).id)
  useSubscription(() => {
    const api = hostCanvasApi(reader)
    if (!api?.getSelectedElement) return () => {}
    void getEditingBreakpoint(reader).then(setEditingBreakpoint)
    const unsubBreakpoint = api.subscribe?.('mediaquery', (bp) => {
      const nextDefs = hostBreakpointDefs(reader.getState())
      setEditingBreakpoint(findBreakpointId(nextDefs, bp) ?? baseBreakpoint(nextDefs).id)
    })
    return () => { unsubBreakpoint?.() }
  }, [reader])
  // Canvas breakpoint buttons are the editing context. Without this, clicking
  // Tablet on the canvas left the panel on Base — every edit landed at every width.
  const [followed, setFollowed] = useState<BreakpointId | null>(null)
  if (followed !== editingBreakpoint) {
    setFollowed(editingBreakpoint)
    const nextDefs = hostBreakpointDefs(reader.getState())
    if (nextDefs.some((bp) => bp.id === editingBreakpoint)) {
      const nextKey = panelContextKeyForBreakpoint(editingBreakpoint, nextDefs)
      setContext((prev) => (prev === nextKey ? prev : nextKey))
    }
  }
  return editingBreakpoint
}

export function useStyleContexts({ scan, target, choice, native, source, editingBreakpoint }: {
  scan: StyleScanState
  target: EditTarget
  choice: SelectorChoice
  native: NativeModelState
  source: Pick<StyleSourceState, 'sourceDoc'>
  editingBreakpoint: BreakpointId
}) {
  const { docByKey } = scan
  const { typedContexts, context, setContext, stickyContextRef, pendingDefaultRef } = target
  const { model, activeSelector, selectActiveSelector } = choice
  const { nativeModel } = native
  const { sourceDoc } = source
  const breakpoints = useStyleStore((s) => s.breakpoints)
  const defs = useMemo(() => hostBreakpointDefs({ breakpoints }), [breakpoints])
  // Every embed query the picked element could switch to: Base + each
  // @media/@container block in the embeds whose rules match this element.
  const allContextKeys = useMemo<ContextKey[]>(() => {
    const keys: ContextKey[] = ['']
    const seen = new Set<ContextKey>([''])
    const take = (doc: StyleDoc) => {
      for (const region of doc.regions) {
        for (const block of listAtRuleBlocks(region)) {
          const ctx = block.atContext.join(' › ')
          if (!seen.has(ctx)) { seen.add(ctx); keys.push(ctx) }
        }
      }
    }
    if (model) {
      const matchedDocKeys = new Set([...model.base, ...model.conditional].map((m) => m.rule.embedKey))
      for (const [key, doc] of docByKey) {
        if (!matchedDocKeys.has(key)) continue
        take(doc)
      }
    }
    // Every query the file being written into already uses, whether or not this
    // element has a rule in one. That dropdown is where a query is chosen to
    // write into, and a stylesheet's own queries are the ones worth offering: a
    // component with a `prefers-reduced-motion` block should offer it on every
    // element in that component, not only on the ones already inside it.
    if (sourceDoc) take(sourceDoc)
    // Queries typed into the add-selector field (may not exist in any embed yet).
    for (const ctx of typedContexts) { if (!seen.has(ctx)) { seen.add(ctx); keys.push(ctx) } }
    return keys
  }, [model, docByKey, typedContexts, sourceDoc])
  // Embed queries where THIS element actually has styles — so custom @media /
  // @container (and up-breakpoints) only appear in the dropdown when used. The
  // current context is kept so viewing an empty query doesn't hide itself.
  // The at-contexts the file being written into holds — the component's own
  // queries, as opposed to ones reaching this element from a page stylesheet.
  const sourceContexts = useMemo(() => {
    const set = new Set<string>()
    if (sourceDoc) {
      for (const region of sourceDoc.regions) {
        for (const block of listAtRuleBlocks(region)) set.add(block.atContext.join(' › '))
      }
    }
    return set
  }, [sourceDoc])
  const styledEmbedContexts = useMemo(() => {
    const set = new Set<string>()
    if (model) for (const info of indexContexts(model, allContextKeys)) if (info.hasStyles) set.add(info.key)
    if (context) set.add(context)
    // …plus the queries the file being written into already uses. Those are
    // offered for any element in it: the dropdown is how you get INTO a query
    // to write the first rule there, so hiding a query until something is
    // already in it is a door that only opens from the far side.
    for (const key of sourceContexts) set.add(key)
    return set
  }, [model, allContextKeys, context, sourceContexts])
  // The unified context list: Base + the default project breakpoints (always) +
  // breakpoints/queries the element uses. Drives the dropdown and which breakpoint
  // native reads/writes target.
  const styleContexts = useMemo<StyleContext[]>(() => {
    const list = buildStyleContexts(defs, allContextKeys, nativeModel, editingBreakpoint, styledEmbedContexts, sourceContexts)
    // Keep the manually-selected query available on any element — even one with no
    // styles there yet — so switching elements stays on it and you can add a style.
    // Only needed for custom @media/@container (breakpoints are always built).
    const sticky = stickyContextRef.current
    if (context && sticky && sticky.key === context && !list.some((c) => c.key === context)) list.push(sticky)
    return list
  }, [defs, allContextKeys, nativeModel, editingBreakpoint, styledEmbedContexts, sourceContexts, context])
  const currentContext = useMemo<StyleContext>(
    () => styleContexts.find((entry) => entry.key === context)
      ?? styleContexts[0]
      ?? { key: '', label: 'Base', breakpoint: baseBreakpoint(defs).id, embedAtContext: '' },
    [styleContexts, context, defs],
  )
  // Remember the selected context object so it survives an element switch (the list
  // rebuilds per element; a custom query the new element lacks gets re-injected above).
  if (currentContext.key === context) stickyContextRef.current = currentContext
  // Per-context dropdown info: embed hasStyles/combos (for the dot + auto-highlight)
  // plus whether the breakpoint carries native values.
  const contextInfos = useMemo<ContextInfo[]>(() => {
    const projectedModel = model ?? EMPTY_RULE_MODEL
    const embedKeys = [...new Set(styleContexts.map((c) => c.embedAtContext).filter((k): k is string => k != null))]
    const embedByKey = new Map(indexContexts(projectedModel, embedKeys).map((info) => [info.key, info]))
    return styleContexts.map((sc) => {
      const embed = sc.embedAtContext != null ? embedByKey.get(sc.embedAtContext) : undefined
      const nativeHas = sc.breakpoint ? nativeHasValues(nativeModel, sc.breakpoint, defs) : false
      return {
        key: sc.key,
        hasStyles: (embed?.hasStyles ?? false) || nativeHas,
        styledCombos: embed?.styledCombos ?? [],
        bestTokens: embed?.bestTokens ?? null,
      }
    })
  }, [model, styleContexts, nativeModel, defs])
  // Switching context auto-selects a selector that has styles in the new query:
  // keep the current pick if it's styled there, otherwise jump to the strongest.
  const onContextChange = useCallback((next: ContextKey) => {
    pendingDefaultRef.current = false
    setContext(next)
    const nextContext = styleContexts.find((entry) => entry.key === next)
    if (!nextContext || !model) return
    // Only selectors with styles IN this context (drop the dimmed other-context ones).
    // Never jump to a global selector (`:focus-visible`, `*`): editing one edits
    // most of the site, and it isn't about this element.
    const styled = styledSelectorsFor(model, nativeModel, nextContext, defs)
      .filter((s) => s.inContext !== false && !isGlobalSelector(s.text))
    if (!styled.length) return
    if (activeSelector && styled.some((s) => selectorsMatch(s.text, activeSelector))) return
    selectActiveSelector(styled[styled.length - 1].text)
  }, [defs, styleContexts, model, nativeModel, activeSelector, selectActiveSelector])

  return { allContextKeys, styleContexts, currentContext, contextInfos, onContextChange }
}

export type StyleContexts = ReturnType<typeof useStyleContexts>
