// consumer: style-panel selector choice — the element's snapshot and tokens, the
// default pick for a new element, and every way the active selector changes: token
// chips, a picked or typed selector, deselect, and jumping to an overriding selector.
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { nextFrame, useExternalSync } from '../../framework'
import { defaultSelectorTokens, selectorToClassTokens, snapshotTokens, tokensToSelector } from './lib/element-tokens'
import { stateForSelector } from './lib/resolved'
import { chooseTypedSelector } from './lib/css'
import { formatNestSource } from './lib/nest-identity'
import { canonicalCompound, scopeForSelector, selectorForScope } from './lib/selectors'
import { useSelectionStore, selectPseudoScope } from '../../client/selection/useSelectionStore'
import type { SelectorSuggestion } from './SelectorPicker'
import type { HostReader } from './lib/host-reader'
import type { SaveState } from './useSaveState'
import type { EditTarget } from './useEditTarget'
import { standaloneNativeClass } from './useNativeModel'
import type { StyleScanState } from './useEmbedScan'
import { withoutClasses, addLoneClass, typedClassSelector } from './useClassSync'
import type { RefObject } from 'react'
import { findNode, propText } from './lib/host'
import { elementChipFor } from './lib/element-chip'
import { mintElementClass } from '../../../shared/elementClass.ts'
import { useHostClassList } from './useHostClassList.ts'

export function useSelectorChoice({ reader, rootRef, save, scan, target, removedClasses }: {
  reader: HostReader
  rootRef: RefObject<HTMLDivElement | null>
  save: SaveState
  scan: StyleScanState
  target: EditTarget
  removedClasses: ReadonlySet<string>
}) {
  const { setNativeFallback } = save
  const { scan: scanState, quickSnapshot, selectedRef, primedRef } = scan
  const {
    selectedTokens, setSelectedTokens, tokenIdentityRef, pendingDefaultRef, defaultTokensRef,
    pick, setPick, stateKey, setStateKey, activeSelectorRef,
    setContext, setTypedContexts, typedPathRef, setActiveNest,
  } = target
  // Prefer the scan's full rootSnapshot; fall back to the fast quick snapshot so
  // the chips show while the scan is still running. Either can still carry a class
  // the element has just lost (both union in what the preview last reported), so
  // those are taken out here rather than waited out.
  const snapshot = useMemo(
    () => withoutClasses(scanState?.rootSnapshot ?? quickSnapshot ?? undefined, removedClasses),
    [scanState, quickSnapshot, removedClasses],
  )
  const model = scanState?.model
  const tokens = useMemo(() => snapshotTokens(snapshot), [snapshot])
  const projectClasses = useHostClassList('projectClasses')
  const markupClasses = useHostClassList('markupClasses')
  const node = useSyncExternalStore(reader.subscribe, () => {
    const { nodes, selectedId } = reader.getState()
    return selectedId ? findNode(nodes, selectedId) : null
  })
  const authored = propText(node, 'class').split(/\s+/)
  const elementChip = elementChipFor(node, [...authored, ...(snapshot?.classes ?? [])], reader.getState().acceptsClass)
  // Autocomplete suggestions for the add-selector input: the element's tag, each
  // class, each data attribute (presence, then valued), then its combo class chains
  // (cumulative in applied order, like a classic panel combos).
  const selectorSuggestions = useMemo<SelectorSuggestion[]>(() => {
    const out: SelectorSuggestion[] = []
    const tagTok = tokens.find((t) => t.kind === 'tag')
    if (tagTok) out.push({ selector: tagTok.label ?? tagTok.name, kind: 'tag' })
    const classNames = tokens
      .filter((t) => t.kind === 'class')
      .map((t) => t.label ?? t.name.slice('class:'.length))
    for (const cls of classNames) out.push({ selector: `.${cls}`, kind: 'class' })
    const attrNames = tokens
      .filter((t) => t.kind === 'attribute')
      .map((t) => t.label ?? t.name.slice('attr:'.length))
    for (const name of attrNames) out.push({ selector: `[${name}]`, kind: 'attribute' })
    for (const name of attrNames) {
      const value = snapshot?.attributes?.[name]
      if (value) out.push({ selector: `[${name}="${value}"]`, kind: 'attribute-value' })
    }
    for (let i = 2; i <= classNames.length; i += 1) {
      out.push({ selector: classNames.slice(0, i).map((c) => `.${c}`).join(''), kind: 'combo' })
    }
    return out
  }, [tokens, snapshot])
  // Re-default the picked selector when the element changes: the element's FIRST
  // class → else last data attribute → else the tag. Also reset context/state.
  //
  // It used to be every class the element has, joined — the editor's model, where
  // a combo IS the thing being styled. Here it meant the first property written
  // created `.layout.card.theme-dark.flex-grow.theme-brand { … }`, and because
  // the combo then counted as "already styled", the upgrade below kept it and
  // every property after it landed there too. A five-class rule nothing else can
  // reuse, built one property at a time, from a default nobody chose.
  //
  // The primary class is what a class system is authored against; a combo is a
  // deliberate act, so it takes picking that chip.
  const redefaultTokens = () => {
    const identity = tokens.map((token) => token.name).join('|')
    if (identity === tokenIdentityRef.current) return
    const sameElement = tokenIdentityRef.current !== ''
    tokenIdentityRef.current = identity
    const keptTokens = sameElement && pick.kind === 'selector'
      ? selectorToClassTokens(pick.text, tokens)
      : null
    if (keptTokens) {
      setSelectedTokens(keptTokens)
      return
    }
    const next = elementChip.kind === 'pending' ? [] : defaultSelectorTokens(tokens)
    setSelectedTokens(next)
    setPick({ kind: 'tokens' })
    setActiveNest(null)
    typedPathRef.current = null
    defaultTokensRef.current = next
    pendingDefaultRef.current = true
    // Keep the current query (context) — switching elements stays on the same
    // breakpoint/query so you can style a different element within it. It only
    // changes when you pick a different query yourself.
    setStateKey('')
    // Keep the picked source embed too: switching elements shouldn't forget where
    // the user chose to add new styles. (It falls back to the first embed only if
    // that source isn't available for the new element — see effectiveSourceSel.)
    setNativeFallback(null)
  }
  const [seenTokens, setSeenTokens] = useState<typeof tokens | null>(null)
  if (seenTokens !== tokens) {
    setSeenTokens(tokens)
    redefaultTokens()
  }
  // The element's identity (tag + classes + attrs) as a stable key — drives the
  // native-style read so it re-runs on selection or class changes, not on every
  // background embed refresh.
  const elementIdentity = useMemo(() => tokens.map((token) => token.name).join('|'), [tokens])
  const selectedSelector = useMemo(() => tokensToSelector(selectedTokens, tokens), [selectedTokens, tokens])
  const pseudoScope = useSelectionStore(selectPseudoScope)
  const setPseudoScope = useSelectionStore((s) => s.setPseudoScope)
  // The full selector currently being edited: an explicit chip/typed pick when set,
  // else the one composed from the token chips. An open pseudo-element scope is
  // appended here, so the first edit writes that layer.
  const picked = pick.kind === 'selector' ? pick.text : pick.kind === 'tokens' ? selectedSelector : ''
  const activeSelector = selectorForScope(picked, pseudoScope)
  activeSelectorRef.current = activeSelector
  const firstClass = snapshot?.classes?.[0]
  const editSelector = activeSelector || (
    elementChip.kind === 'class' ? `.${elementChip.className}`
      : elementChip.kind === 'pending' ? ''
        : firstClass ? `.${firstClass}` : snapshot?.tag ?? ''
  )
  // Pick a simple selector via the element's token chips (always base state).
  const selectTokens = useCallback((names: string[]) => {
    pendingDefaultRef.current = false
    setActiveNest(null)
    typedPathRef.current = null
    setSelectedTokens(names)
    setPick({ kind: 'tokens' })
    setStateKey('')
  }, [setActiveNest])
  // Pick any matched selector (a chip, an override-note jump, or a typed one) as the
  // edit target. Sync the token pick + interaction state so native editing (class +
  // pseudo) still resolves; a complex selector clears the tokens (embed-only) and
  // its rule is created in the selected embed on first edit.
  const selectActiveSelector = useCallback((text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const choice = chooseTypedSelector(trimmed)
    if (choice.kind === 'refuse') return
    const flat = choice.selector
    pendingDefaultRef.current = false
    // `kind: 'nest'` is only returned when the path has two or more steps, so
    // this is the same branch as treating that path as truthy.
    if (choice.kind === 'nest') {
      setActiveNest(choice.path)
      typedPathRef.current = { selector: choice.selector, ctx: choice.atContext.join(' › '), path: choice.path }
    } else {
      setActiveNest(null)
      typedPathRef.current = null
    }
    setPseudoScope(scopeForSelector(flat, useSelectionStore.getState().pseudoScope))
    setPick({ kind: 'selector', text: flat })
    const simple = canonicalCompound(flat).simple
    const matchedTokens = simple ? selectorToClassTokens(flat, tokens) : null
    const standalone = !selectedRef.current ? standaloneNativeClass(flat) : null
    setSelectedTokens(matchedTokens ?? (standalone ? [`class:${standalone}`] : []))
    setStateKey(stateForSelector(flat))
  }, [tokens, setPseudoScope, setActiveNest])
  // Add a selector typed in the field — supports CSS nesting / a query, e.g.
  // `.hero { .title }`, `.hero { @container (width < 50em) { .title } }`, or
  // `.hero { @container (width < 50em) }`: resolve to the deepest selector + its query
  // context and select it there. A plain selector (no braces) is used as-is.
  const addTypedSelector = useCallback((input: string) => {
    const trimmed = typedClassSelector(input)
    if (!trimmed) return
    const choice = chooseTypedSelector(trimmed)
    if (choice.kind === 'refuse') return
    if (choice.kind === 'nest') {
      const ctxKey = choice.atContext.join(' › ')
      if (ctxKey) {
        setTypedContexts((prev) => (prev.includes(ctxKey) ? prev : [...prev, ctxKey]))
        setContext(ctxKey)
      } else {
        setContext('')
      }
      // The chip identity is the nest source, not the flattened selector.
      selectActiveSelector(formatNestSource(choice.path))
      return
    }
    if (addLoneClass(reader, trimmed)) {
      // The element itself changed, so the matches the canvas gave us for these
      // same selectors no longer hold — ask again on the next refresh.
      primedRef.current = null
    }
    selectActiveSelector(trimmed)
  }, [reader, selectActiveSelector])
  // Deselect (click the active chip again): no selector is picked, so the panel
  // shows every property's cascade winner read-only. The first edit re-picks a
  // default target (see autoSelectForEdit).
  const deselect = useCallback(() => {
    pendingDefaultRef.current = false
    setActiveNest(null)
    typedPathRef.current = null
    setSelectedTokens([])
    setPick({ kind: 'winners' })
    setStateKey('')
  }, [setActiveNest])
  // A pending "focus this property's input" request — set when you click an override
  // tag, consumed once the newly-picked selector has rendered.
  const [focusProp, setFocusProp] = useState<string | null>(null)
  // Jump the pick to the selector that overrides the current value (e.g. click
  // `.test.is-2` in the override note) so you can edit whatever actually wins, then
  // focus that property's field.
  const onSelectSelector = useCallback((selectorText: string, prop?: string) => {
    selectActiveSelector(selectorText)
    if (prop) setFocusProp(prop)
  }, [selectActiveSelector])
  useExternalSync(() => {
    if (!focusProp) return
    // Wait a frame so the re-picked selector's fields have rendered, then focus.
    return nextFrame(() => {
      const el = rootRef.current?.querySelector<HTMLElement>(`[data-prop="${focusProp}"]`)
      el?.focus()
      // eslint-disable-next-line local/no-unvalidated-assertion
      const field = el as HTMLInputElement | HTMLTextAreaElement | null
      if (field && typeof field.select === 'function') field.select()
      setFocusProp(null)
    })
  }, [focusProp])

  const selectElement = () => {
    if (elementChip.kind === 'class') selectActiveSelector(`.${elementChip.className}`)
    else if (elementChip.kind === 'pending') selectTokens([])
  }

  const mintForEdit = (): string | null => {
    if (elementChip.kind !== 'pending') return null
    const selector = selectorForScope(`.${mintElementClass(new Set([...projectClasses, ...markupClasses]))}${stateKey}`, pseudoScope)
    selectActiveSelector(selector)
    return selector
  }

  const pendingActive = elementChip.kind === 'pending' && pick.kind === 'tokens' && !activeSelector
  const pendingView = `${stateKey}${pseudoScope ? `::${pseudoScope}` : ''}`
  const pendingPresets = pendingActive
    ? {
        isActive: (suffix: string) => suffix === stateKey || suffix === `::${pseudoScope}`,
        toggle: (suffix: string) => {
          const scope = scopeForSelector(suffix, null)
          if (scope) { setPseudoScope(pseudoScope === scope ? null : scope); return }
          const state = stateForSelector(suffix)
          setStateKey(stateKey === state ? '' : state)
        },
      }
    : null

  return {
    snapshot, model, tokens, selectorSuggestions, elementIdentity, activeSelector, editSelector, elementChip,
    viewSelector: pendingActive ? pendingView : activeSelector, pendingPresets,
    winnersOpen: pick.kind === 'winners', activePicked: pick.kind === 'selector',
    selectTokens, selectActiveSelector, selectElement, addTypedSelector, deselect, onSelectSelector, mintForEdit,
  }
}

export type SelectorChoice = ReturnType<typeof useSelectorChoice>
