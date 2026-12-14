// consumer: style-panel selector chips — which selectors style the element in a
// context, the chip list in display order, and upgrading a new element's default pick
// to a selector that is actually styled.
import { useMemo } from 'react'
import { useExternalSync } from '../../framework'
import type { RuleModel } from './lib/cascade'
import { tokensToSelector } from './lib/element-tokens'
import { listMatchedSelectors, selectorKey, selectorsMatch, stateForSelector, type MatchedSelector, type StyleContext } from './lib/resolved'
import { formatNestSource, nestKey } from './lib/nest-identity'
import { baseBreakpoint, nativeSelectorChips, type BreakpointDef } from './lib/native-styles'
import { hostBreakpointDefs } from './lib/host-breakpoint-defs'
import { canonicalCompound, chipInLayerView, compareSpecificity } from './lib/selectors'
import type { NativeModel, Specificity } from './lib/types'
import { useStyleStore } from './useStyleStore'
import { isGlobalSelector } from './SelectorPicker'
import type { EditTarget } from './useEditTarget'
import type { NativeModelState } from './useNativeModel'
import type { SelectorChoice } from './useSelectorChoice'
import type { StyleContexts } from './useStyleContexts'
import { isElementClass } from '../../../shared/elementClass.ts'
import { hasElementChip, sharedClasses } from './lib/element-chip'
import { elementClassTarget } from './lib/style-write'

// The selectors that carry styles for the element in a given context: embed
// selectors matching it there, plus native class-style selectors with values at
// the context's breakpoint. Sorted weakest → strongest. Shared by the chip picker
// and the on-context-switch auto-select.
// Depth of the applied class chain a selector's classes form a PREFIX of (1 = the
// base class `.test`, 2 = `.test.is-2`, …), or 0 when they aren't that prefix (a
// standalone/global class like `.is-2`). `classList` is the element's applied
// classes, primary first.
function chainPrefixDepth(classes: string[], classList: string[]): number {
  const k = classes.length
  if (!k || k > classList.length) return 0
  const set = new Set(classes)
  if (set.size !== k) return 0
  for (let i = 0; i < k; i += 1) if (!set.has(classList[i])) return 0
  return k
}

const RANK = { element: 0, chain: 1, class: 2, tag: 3, attribute: 4, complex: 5 } as const

function selectorOrder(text: string, classList: string[]): [number, number, number] {
  const canon = canonicalCompound(text)
  const classes = canon.tokens.filter((t) => t.startsWith('class:')).map((t) => t.slice('class:'.length))
  const hasTag = canon.tokens.some((t) => t.startsWith('tag:'))
  const hasAttr = canon.tokens.some((t) => t.startsWith('attr:'))
  const pseudo = text.includes(':') ? 1 : 0 // a pseudo variant sorts after its plain selector
  if (!canon.oneCompound) return [RANK.complex, 0, 0]
  if (classes.length === 1 && !hasTag && !hasAttr && isElementClass(classes[0] ?? '')) return [RANK.element, 0, pseudo]
  if (classes.length) {
    const depth = chainPrefixDepth(classes, classList)
    if (depth > 0) return [RANK.chain, depth, pseudo]
    // Not a prefix chain of the applied classes. These all used to tie at 0 and
    // fall through to specificity, then alphabetical — so the chips came out in
    // an order the element knows nothing about. Rank them by where the class
    // actually sits in `class="…"` instead. A combo sorts by its last applied
    // class; a class that isn't on the element at all goes after them.
    let applied = -1
    for (const cls of classes) {
      const at = classList.indexOf(cls)
      if (at > applied) applied = at
    }
    return [RANK.class, applied === -1 ? classList.length : applied, pseudo]
  }
  if (hasAttr) return [RANK.attribute, 0, pseudo]
  if (hasTag) return [RANK.tag, 0, 0]
  return [RANK.complex, 0, 0]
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

function sharedChip(text: string, shared: ReadonlySet<string>): boolean {
  if (elementClassTarget(text)) return true
  const canon = canonicalCompound(text)
  return canon.splittable && canon.tokens.length > 0 &&
    canon.tokens.every((tok) => tok.startsWith('class:') && shared.has(tok.slice('class:'.length)))
}

export function useSelectorChips({ choice, target, native, contexts, removedClasses }: {
  choice: SelectorChoice
  target: EditTarget
  native: NativeModelState
  contexts: StyleContexts
  removedClasses: ReadonlySet<string>
}): MatchedSelector[] {
  const { model, activeSelector, activePicked, tokens, snapshot, elementChip } = choice
  const { activeNest } = target
  const elementText = elementChip.kind === 'class' ? `.${elementChip.className}` : ''
  const { nativeModel } = native
  const { currentContext } = contexts
  const breakpoints = useStyleStore((s) => s.breakpoints)
  const defs = useMemo(() => hostBreakpointDefs({ breakpoints }), [breakpoints])
  const nodes = useStyleStore((s) => s.nodes)
  const selectedIds = useStyleStore((s) => s.selectedIds)
  const shared = useMemo(() => sharedClasses(nodes, selectedIds), [nodes, selectedIds])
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
    // A chip is a selector that targets THIS element. One that hangs off a class the
    // element no longer has doesn't any more — drop it now instead of leaving it in
    // the well until the next resolve. Complex selectors are left to that resolve:
    // the class may be an ancestor's, which this can't tell apart.
    const list = styledSelectorsFor(model, nativeModel, currentContext, defs).filter((sel) => {
      if (!chipInLayerView(activeSelector, sel.text)) return false
      if (shared && !sharedChip(sel.text, shared)) return false
      if (!removedClasses.size) return true
      const canon = canonicalCompound(sel.text)
      return !(canon.simple && canon.tokens.some((tok) => removedClasses.has(tok)))
    })
    if (elementText && chipInLayerView(activeSelector, elementText) && !list.some((s) => selectorsMatch(s.text, elementText))) {
      list.push({ text: elementText, specificity: [0, 1, 0], state: '', simple: true, key: `element:${elementText}`, inContext: true })
    }
    if (activeNest && activeNest.length >= 2) {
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
    } else if (activeSelector && !list.some((s) => selectorsMatch(s.text, activeSelector))) {
      const canon = canonicalCompound(activeSelector)
      const own = canon.simple && canon.tokens.every((tok) => ownTokens.has(tok))
      if (!own || activePicked) {
        list.push({ text: activeSelector, specificity: [0, 0, 0], state: stateForSelector(activeSelector), simple: canon.simple, key: `active:${activeSelector}`, pending: true, inContext: true })
      }
    }
    const classList = snapshot?.classList ?? []
    return list
      .map((s) => ({ s, rank: selectorOrder(s.text, classList) }))
      .sort((a, b) =>
        a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2] ||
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
  }, [defs, model, nativeModel, currentContext, activeSelector, activeNest, activePicked, tokens, snapshot, removedClasses, elementText, shared])
  return selectorChips
}

export function useStyledDefaultSelector({ choice, target, native, contexts }: {
  choice: SelectorChoice
  target: EditTarget
  native: NativeModelState
  contexts: StyleContexts
}) {
  const { model, tokens, elementIdentity, snapshot, selectActiveSelector, elementChip } = choice
  const ownsElementChip = hasElementChip(elementChip)
  const { pendingDefaultRef, defaultTokensRef, context } = target
  const { nativeModel, nativeIdentityRef } = native
  const { styleContexts } = contexts
  const breakpoints = useStyleStore((s) => s.breakpoints)
  const defs = useMemo(() => hostBreakpointDefs({ breakpoints }), [breakpoints])
  // On selecting a new element, upgrade the raw all-classes default to the strongest
  // selector actually STYLED in the current context — so if `.media_card_title` is
  // styled in `@container (…)` but the full combo isn't, we land on `.media_card_title`.
  // Runs once the model is ready for the new element; skips if you already picked.
  useExternalSync(() => {
    if (!pendingDefaultRef.current || !model || ownsElementChip) return
    // Wait until nativeModel is the CURRENT element's — it loads via a separate async
    // effect and lags the embed model on a switch. Defaulting off a stale nativeModel
    // would pick the previous element's native selectors (and clobber pendingDefaultRef),
    // leaving that selector stuck as a pending chip. Re-runs when nativeModel catches up.
    if (nativeIdentityRef.current !== elementIdentity) return
    const cur = styleContexts.find((entry) => entry.key === context)
    if (!cur) return
    const styled = styledSelectorsFor(model, nativeModel, cur, defs).filter((s) => s.inContext !== false)
    // Nothing styled yet — likely mid-scan (embeds still streaming). Leave the default
    // armed so we retry as they arrive, instead of committing to the unstyled combo.
    if (!styled.length) return
    pendingDefaultRef.current = false
    // A global selector must never become the default. It matches nearly every
    // element, so picking one would both force its (hidden) chip back on screen
    // and point the style fields at a rule that isn't about this element —
    // editing `:focus-visible` here would restyle the whole site. With only
    // globals styling this element, the composed token selector stays the pick.
    const local = styled.filter((s) => !isGlobalSelector(s.text))
    if (!local.length) return
    // Use the FRESH default the effect just set (not `activeSelector`, which is still
    // the previous element's here). Keep it if it's already styled, else pick the strongest.
    const defaultSel = tokensToSelector(defaultTokensRef.current, tokens)
    if (defaultSel && local.some((s) => selectorsMatch(s.text, defaultSel))) return
    // Fall back to the FIRST applied class that has styles (the primary block class in
    // Lumos) rather than styled[last] — utility classes (u-*) sort last by name and
    // shouldn't win the default just because their specificity ties the base class.
    //
    // Every class, not just the defaulted one: the default is now the first class
    // alone, and if THAT one has no styles the next one along is still a better
    // answer than a selector picked by specificity.
    const primaryStyled = tokens
      .filter((token) => token.kind === 'class')
      .map((token) => token.name)
      .flatMap((tok) => {
        const found = local.find((s) => selectorsMatch(s.text, tokensToSelector([tok], tokens)))
        return found ? [found] : []
      })[0]
    // Otherwise the FIRST selector in chip display order after the tag — the element's
    // own class/nesting selector (`.hero_component > .hero_paragraph`), not the highest-
    // specificity one (a foreign `:not(…) > :is(…)` shouldn't win the default).
    const classList = snapshot?.classList ?? []
    const inChipOrder = [...local]
      .map((s) => ({ s, rank: selectorOrder(s.text, classList) }))
      .sort((a, b) =>
        a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2] ||
        compareSpecificity(a.s.specificity, b.s.specificity) || a.s.text.localeCompare(b.s.text))
      .map((e) => e.s)
    const firstAfterTag = inChipOrder.find((s) => selectorOrder(s.text, classList)[0] !== RANK.tag)
    selectActiveSelector((primaryStyled ?? firstAfterTag ?? inChipOrder[0] ?? local[local.length - 1]).text)
  }, [defs, model, nativeModel, context, styleContexts, tokens, elementIdentity, snapshot, selectActiveSelector, ownsElementChip])
}
