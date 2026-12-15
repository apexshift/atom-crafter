// consumer: style-panel selector chips — which selectors style the element in a
// context, the chip list in display order, and upgrading a new element's default pick
// to a selector that is actually styled.
import { useMemo } from 'react'
import type { RuleModel } from './lib/cascade'
import { chipRank, chipSharedWithSelection, compareChipRank, sharedClassNames } from './lib/element-tokens'
import { isElementClass } from '../../../shared/elementClass.ts'
import { listMatchedSelectors, selectorKey, selectorsMatch, stateForSelector, type MatchedSelector, type StyleContext } from './lib/resolved'
import { formatNestSource, nestKey } from './lib/nest-identity'
import { baseBreakpoint, nativeSelectorChips, type BreakpointDef } from './lib/native-styles'
import { hostBreakpointDefs } from './lib/host-breakpoint-defs'
import { canonicalCompound, chipInLayerView, compareSpecificity } from './lib/selectors'
import type { NativeModel, Specificity } from './lib/types'
import { findNode, propText } from './lib/host'
import { useSelectionStore, selectSelectedIds } from '../../client/selection/useSelectionStore'
import { useStyleStore } from './useStyleStore'
import type { EditTarget } from './useEditTarget'
import type { NativeModelState } from './useNativeModel'
import type { SelectorChoice } from './useSelectorChoice'
import type { StyleContexts } from './useStyleContexts'

function chipOrder(sel: MatchedSelector, classList: readonly string[]): [number, number, number] {
  return chipRank(sel.text, classList, sel.role)
}

export function styledSelectorsFor(
  model: RuleModel | undefined,
  nativeModel: NativeModel | null,
  context: StyleContext,
  defs: readonly BreakpointDef[],
): MatchedSelector[] {
  const byKey = new Map<string, MatchedSelector>()
  const add = (chip: MatchedSelector) => { if (!byKey.has(chip.key)) byKey.set(chip.key, chip) }
  if (model) {
    for (const sel of listMatchedSelectors(model, context.embedAtContext ?? ' native-only')) add(sel)
  }
  // Native class styles have no per-query context — only breakpoints. List them in
  // EVERY context (dimmed when the current one is a query they can't target — e.g. a
  // container query — or a breakpoint they aren't styled at). inContext holds only
  // when the context IS a breakpoint the selector is actually styled at.
  for (const ns of nativeSelectorChips(nativeModel, context.breakpoint ?? baseBreakpoint(defs).id, defs)) {
    const key = selectorKey(ns.text)
    const inContext = context.breakpoint ? ns.inContext : false
    const existing = byKey.get(key)
    if (existing) { if (inContext) existing.inContext = true; continue }
    // eslint-disable-next-line local/no-unvalidated-assertion
    byKey.set(key, { text: ns.text, specificity: [0, ns.classDepth, 0] as Specificity, state: ns.state, simple: true, key, inContext })
  }
  return [...byKey.values()].sort(
    (a, b) => compareSpecificity(a.specificity, b.specificity) || a.text.localeCompare(b.text),
  )
}

export function useSelectorChips({ choice, target, native, contexts, removedClasses }: {
  choice: SelectorChoice
  target: EditTarget
  native: NativeModelState
  contexts: StyleContexts
  removedClasses: ReadonlySet<string>
}): MatchedSelector[] {
  const { model, activeSelector, tokens, snapshot, showElementChip } = choice
  const { selectedSelectorText, activeNest } = target
  const { nativeModel } = native
  const { currentContext } = contexts
  const breakpoints = useStyleStore((s) => s.breakpoints)
  const nodes = useStyleStore((s) => s.nodes)
  const selectedIds = useSelectionStore(selectSelectedIds)
  const defs = useMemo(() => hostBreakpointDefs({ breakpoints }), [breakpoints])
  // Every selector (with styles) that targets this element in the current context —
  // the element's own classes, stateful, and complex/ancestor selectors — for the
  // chip picker. Include the active selector even when it has no rule yet (a fresh
  // pick/typed one) so it shows as selected while you add its first property.
  const selectorChips = useMemo<MatchedSelector[]>(() => {
    // Show EVERY selector that styles this element in any query. The picker dims the
    // ones not styled in the current query (inContext === false) rather than hiding
    // them — so switching queries keeps the full list visible instead of dropping
    // selectors that only have styles elsewhere.
    const ownTokens = new Set(tokens.map((t) => t.name))
    const sharedNames = selectedIds.length > 1
      ? sharedClassNames(selectedIds.map((id) => propText(findNode(nodes, id), 'class').split(/\s+/).filter(Boolean)))
      : null
    const shared = sharedNames ? new Set(sharedNames) : null
    // A chip is a selector that targets THIS element. One that hangs off a class the
    // element no longer has doesn't any more — drop it now instead of leaving it in
    // the well until the next resolve. Complex selectors are left to that resolve:
    // the class may be an ancestor's, which this can't tell apart.
    const list = styledSelectorsFor(model, nativeModel, currentContext, defs).filter((sel) => {
      if (!chipInLayerView(activeSelector, sel.text)) return false
      if (shared && !chipSharedWithSelection(sel.text, sel.role, shared)) return false
      if (!removedClasses.size) return true
      const canon = canonicalCompound(sel.text)
      return !(canon.simple && canon.tokens.some((tok) => removedClasses.has(tok)))
    })
    // Show the active selector as a pending (dashed/outlined) chip while it has no rule
    // yet, so a freshly typed/picked selector stays visible until its first property
    // lands (then it becomes a solid styled chip). We show it for a complex/typed
    // selector always, and for the element's OWN classes only when the user explicitly
    // typed or picked one (`selectedSelectorText` set) — the AUTO-composed default
    // (`.card`, `div`) stays hidden since its token chip already indicates the pick.
    // Switching elements/selectors clears `selectedSelectorText` + the active selector,
    // so the pending chip disappears on its own when you move on without adding styles.
    const kept = (text: string, role?: MatchedSelector['role']) => !shared || chipSharedWithSelection(text, role, shared)
    if (activeNest && activeNest.length >= 2 && kept(activeSelector)) {
      const key = nestKey(activeNest)
      if (!list.some((s) => s.key === key)) {
        list.push({
          text: activeSelector,
          display: formatNestSource(activeNest),
          nest: activeNest,
          specificity: [0, 0, 0],
          state: stateForSelector(activeSelector),
          simple: false,
          key,
          pending: true,
          inContext: true,
        })
      }
    } else if (activeSelector && kept(activeSelector) && !list.some((s) => selectorsMatch(s.text, activeSelector))) {
      const canon = canonicalCompound(activeSelector)
      const own = canon.simple && canon.tokens.every((tok) => ownTokens.has(tok))
      if (!own || selectedSelectorText != null) {
        list.push({ text: activeSelector, specificity: [0, 0, 0], state: stateForSelector(activeSelector), simple: canon.simple, key: `active:${activeSelector}`, pending: true, inContext: true })
      }
    }
    const classList = snapshot?.classList?.length ? snapshot.classList : (snapshot?.classes ?? [])
    const elementName = classList.find((name) => isElementClass(name)) ?? null
    if (elementName) {
      const text = `.${elementName}`
      const styled = list.some((sel) => sel.text === text || sel.text.startsWith(`${text}:`))
      const base = list.find((sel) => sel.text === text)
      if (base) base.role = 'element'
      else {
        list.push({
          text,
          specificity: [0, 1, 0],
          state: '',
          simple: true,
          key: `element:${text}`,
          pending: !styled,
          inContext: true,
          role: 'element',
        })
      }
    } else if (showElementChip && !list.some((sel) => sel.role === 'element')) {
      list.push({
        text: 'element',
        display: 'element',
        specificity: [0, 1, 0],
        state: '',
        simple: true,
        key: 'pending-element',
        pending: true,
        inContext: true,
        role: 'element',
      })
    }
    for (const name of sharedNames ?? classList) {
      if (isElementClass(name)) continue
      const text = `.${name}`
      if (list.some((sel) => sel.text === text)) continue
      list.push({
        text,
        specificity: [0, 1, 0],
        state: '',
        simple: true,
        key: `class:${name}`,
        pending: true,
        inContext: true,
        role: 'class',
      })
    }
    const tagName = snapshot?.tag
    if (tagName && !list.some((sel) => sel.text === tagName)) {
      list.push({
        text: tagName,
        specificity: [0, 0, 1],
        state: '',
        simple: true,
        key: `tag:${tagName}`,
        pending: true,
        inContext: true,
        role: 'tag',
      })
    }
    for (const key of Object.keys(snapshot?.attributes ?? {}).filter((name) => name.startsWith('data-')).sort()) {
      const text = `[${key}]`
      if (list.some((sel) => sel.text === text)) continue
      list.push({
        text,
        specificity: [0, 0, 1],
        state: '',
        simple: true,
        key: `attr:${key}`,
        pending: true,
        inContext: true,
        role: 'attribute',
      })
    }
    return list
      .map((s) => ({ s, rank: chipOrder(s, classList) }))
      .sort((a, b) =>
        compareChipRank(a.rank, b.rank) ||
        compareSpecificity(a.s.specificity, b.s.specificity) ||
        (a.s.order != null && b.s.order != null ? a.s.order - b.s.order : 0) ||
        a.s.text.localeCompare(b.s.text))
      .map((entry) => {
        const s = entry.s
        // In a query context, show the display with an `@` at the query position;
        // on Base / other contexts show the plain nested display.
        const inQuery = !!currentContext.embedAtContext && s.inContext !== false && !!s.queryDisplay
        return inQuery ? { ...s, display: s.queryDisplay } : s
      })
  }, [defs, model, nativeModel, currentContext, activeSelector, activeNest, selectedSelectorText, tokens, snapshot, removedClasses, showElementChip, nodes, selectedIds])
  return selectorChips
}

