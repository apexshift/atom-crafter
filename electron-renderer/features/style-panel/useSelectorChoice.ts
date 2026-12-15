// consumer: style-panel selector choice — the element's snapshot and tokens, the
// default pick for a new element, and every way the active selector changes: token
// chips, a picked or typed selector, deselect, and jumping to an overriding selector.
import { useCallback, useMemo, useState } from 'react'
import { nextFrame, useExternalSync } from '../../framework'
import { defaultSelectorTokens, PENDING_ELEMENT_TOKEN, selectorToClassTokens, snapshotTokens, tokensToSelector } from './lib/element-tokens'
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
import { findNode } from './lib/host'
import { isElementClass } from '../../../shared/elementClass.ts'
import { useHostClassList } from './useHostClassList.ts'
import type { ClassToken } from './components/ClassPicker'

function fallbackTokens(tokens: ClassToken[]): string[] {
  const classes = tokens.filter((token) => token.kind === 'class')
  const firstClass = classes[0]
  if (firstClass) return [firstClass.name]
  const attrs = tokens.filter((token) => token.kind === 'attribute')
  const lastAttr = attrs[attrs.length - 1]
  if (lastAttr) return [lastAttr.name]
  const first = tokens[0]
  return first ? [first.name] : []
}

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
    selectedTokens, setSelectedTokens, chipHome, setChipHome, elementState, setElementState,
    tokenIdentityRef, pendingDefaultRef, defaultTokensRef,
    selectedSelectorText, setSelectedSelectorText, setStateKey, activeSelectorRef,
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
  const { nodes, selectedId } = reader.getState()
  const nodeKind = selectedId ? findNode(nodes, selectedId)?.kind : undefined
  const elementName = snapshot?.classes?.find((name) => isElementClass(name)) ?? null
  const pendingElement = chipHome === 'element' && nodeKind === 'element' && elementName == null
  const showElementChip = nodeKind === 'element' || elementName != null
  const takenClasses = useMemo(() => new Set([...projectClasses, ...markupClasses]), [projectClasses, markupClasses])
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
    const identity = `${nodeKind ?? ''}|${tokens.map((token) => token.name).join('|')}`
    if (identity === tokenIdentityRef.current) return
    const sameElement = tokenIdentityRef.current !== ''
    tokenIdentityRef.current = identity
    const keptTokens = sameElement && selectedSelectorText != null
      ? selectorToClassTokens(selectedSelectorText, tokens)
      : null
    if (keptTokens) {
      setSelectedTokens(keptTokens)
      return
    }
    const elementToken = tokens.find((token) => token.kind === 'class' && isElementClass(token.label ?? ''))
    const homeElement = nodeKind === 'element' || elementToken != null
    const next = homeElement ? defaultSelectorTokens(tokens) : fallbackTokens(tokens)
    const pending = next.includes(PENDING_ELEMENT_TOKEN)
    if (sameElement && chipHome === 'element' && elementToken) {
      setSelectedTokens([elementToken.name])
      setSelectedSelectorText(null)
      defaultTokensRef.current = [elementToken.name]
      pendingDefaultRef.current = false
      return
    }
    setChipHome(homeElement ? 'element' : next.length ? 'selector' : 'winners')
    setElementState('')
    setSelectedTokens(pending ? [] : next)
    setSelectedSelectorText(null)
    setActiveNest(null)
    typedPathRef.current = null
    defaultTokensRef.current = pending ? [] : next
    pendingDefaultRef.current = false
    // Keep the current query (context) — switching elements stays on the same
    // breakpoint/query so you can style a different element within it. It only
    // changes when you pick a different query yourself.
    setStateKey('')
    // Keep the picked source embed too: switching elements shouldn't forget where
    // the user chose to add new styles. (It falls back to the first embed only if
    // that source isn't available for the new element — see effectiveSourceSel.)
    setNativeFallback(null)
  }
  const tokenKey = `${nodeKind ?? ''}|${tokens.map((token) => token.name).join('|')}`
  const [seenKey, setSeenKey] = useState<string | null>(null)
  if (seenKey !== tokenKey) {
    setSeenKey(tokenKey)
    redefaultTokens()
  }
  // The element's identity (tag + classes + attrs) as a stable key — drives the
  // native-style read so it re-runs on selection or class changes, not on every
  // background embed refresh.
  const elementIdentity = useMemo(() => tokens.map((token) => token.name).join('|'), [tokens])
  const selectedSelector = useMemo(() => tokensToSelector(selectedTokens, tokens), [selectedTokens, tokens])
  const pseudoScope = useSelectionStore(selectPseudoScope)
  const setPseudoScope = useSelectionStore((s) => s.setPseudoScope)
  const baseSelector = chipHome === 'element'
    ? (elementName ? `.${elementName}${elementState}` : '')
    : chipHome === 'selector'
      ? (selectedSelectorText ?? selectedSelector)
      : ''
  const activeSelector = selectorForScope(baseSelector, pseudoScope)
  activeSelectorRef.current = activeSelector
  const editSelector = activeSelector || (pendingElement ? '' : snapshot?.tag ?? '')
  // Pick a simple selector via the element's token chips (always base state).
  const selectTokens = useCallback((names: string[]) => {
    pendingDefaultRef.current = false
    setChipHome('selector')
    setElementState('')
    setActiveNest(null)
    typedPathRef.current = null
    setSelectedTokens(names)
    setSelectedSelectorText(null)
    setStateKey('')
  }, [setActiveNest, setChipHome, setElementState])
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
    setChipHome('selector')
    setElementState('')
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
    setSelectedSelectorText(flat)
    const simple = canonicalCompound(flat).simple
    const matchedTokens = simple ? selectorToClassTokens(flat, tokens) : null
    const standalone = !selectedRef.current ? standaloneNativeClass(flat) : null
    setSelectedTokens(matchedTokens ?? (standalone ? [`class:${standalone}`] : []))
    setStateKey(stateForSelector(flat))
  }, [tokens, setPseudoScope, setActiveNest, setChipHome, setElementState])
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
    setChipHome('winners')
    setElementState('')
    setActiveNest(null)
    typedPathRef.current = null
    setSelectedTokens([])
    setSelectedSelectorText(null)
    setStateKey('')
  }, [setActiveNest, setChipHome, setElementState])
  const focusElement = useCallback(() => {
    pendingDefaultRef.current = false
    setChipHome('element')
    setElementState('')
    setActiveNest(null)
    typedPathRef.current = null
    setSelectedSelectorText(null)
    const elementToken = tokens.find((token) => token.kind === 'class' && isElementClass(token.label ?? ''))
    setSelectedTokens(elementToken ? [elementToken.name] : [])
    setStateKey('')
  }, [tokens, setActiveNest, setChipHome, setElementState])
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

  return {
    snapshot, model, tokens, selectorSuggestions, elementIdentity, activeSelector, editSelector,
    chipHome, elementState, setElementState, pendingElement, showElementChip, takenClasses, nodeKind,
    selectTokens, selectActiveSelector, addTypedSelector, deselect, focusElement, onSelectSelector,
  }
}

export type SelectorChoice = ReturnType<typeof useSelectorChoice>
