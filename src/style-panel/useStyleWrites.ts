// consumer: style-panel style writes — where a property edit goes: the native class
// style when the selection allows it (falling back to an embed), the picked selector's
// embed rule, or a new rule created in the current context. setProp / clearProp /
// liveSetProp are what every style section calls through StylePanelContext.
import postcss from 'postcss'
import { hslaToRgba } from './lib/color'
import { clampNonNegative } from './lib/css-properties'
import { contextKeyOf, type SourceKey } from './lib/resolved'
import { baseBreakpoint, breakpointForAtContext, mediaParamsForBreakpoint, optionsFor } from './lib/native-styles'
import { hostBreakpointDefs } from './lib/host-breakpoint-defs'
import { createRuleAtRoot, createRuleInAtRule, createNestedRule, createRuleInMedia, createRuleInQuery, ensureNestPath, ensureQueryBlock, listAtRuleBlocks, type NestStep } from './lib/css'
import { applyNativePropertyAt, applyNativeToNewBaseClass, removeNativePropertyAt, writeEmbedDoc } from './lib/embed-sources'
import { writeModelValue } from './lib/style-model'
import {
  liveSuppressMessage,
  restoreRegionCss,
  routeCreateWrite,
  routeLiveWrite,
  shouldCancelStaleWrite,
  snapshotRegionCss,
} from './lib/style-write'
import type { BreakpointId, ParsedRule } from './lib/types'
import type { HostReader } from './lib/host-reader'
import type { SaveState } from './useSaveState'
import type { EditTarget } from './useEditTarget'
import type { NativeModelState, NativeStyles } from './useNativeModel'
import type { EmbedScanState } from './useEmbedScan'
import type { RuleEdits } from './useRuleEdits'
import type { SelectorChoice } from './useSelectorChoice'
import type { StyleContexts } from './useStyleContexts'
import type { ResolvedStyleState } from './useResolvedStyle'
import type { EmbedSource } from './useEmbedSource'

// Whether a value is one the property will actually accept (via CSS.supports).
// Gates LIVE writes so a half-typed / invalid value is never pushed at Webflow's
// native style API (which errors and gets stuck). var()/custom props pass; fails
// open only when CSS.supports is unavailable.
function isSupportedCssValue(prop: string, value: string): boolean {
  const v = value.trim()
  if (!v) return false
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return true
  try { return CSS.supports(prop, v) } catch { return false }
}

// Properties that can only apply as raw CSS — Webflow exposes no Designer API to
// populate its native Transitions UI, so `transition` (and its longhands) always
// write to the embed (custom code) rather than the native class.
const EMBED_ONLY_PROPS = new Set(['transition', 'transition-property', 'transition-duration', 'transition-timing-function', 'transition-delay'])

export function useStyleWrites({ reader, save, scan, target, native, nativeStyles, edits, choice, contexts, style, source }: {
  reader: HostReader
  save: SaveState
  scan: EmbedScanState
  target: EditTarget
  native: NativeModelState
  nativeStyles: NativeStyles
  edits: RuleEdits
  choice: SelectorChoice
  contexts: StyleContexts
  style: ResolvedStyleState
  source: EmbedSource
}) {
  const { setStatus, setBusyBoth, setSaveError, markPending, clearPending, setNativeFallback } = save
  const { docByKey, refreshDerived, inComponentRef, selectedRef } = scan
  const { typedPathRef, stateKey } = target
  const { nativeModel, nativeModelRef } = native
  const { runNativeOp, nativeWriteTargetAt, refreshNative, nativeClearAt, nativeLiveSet } = nativeStyles
  const { onSetProp, onClearProp, onRevertProp, onLiveSetProp, liveOriginRef } = edits
  const { model, activeSelector, selectActiveSelector, snapshot } = choice
  const { currentContext } = contexts
  const { resolved, nativeContextOk, canNative, selectedNativeIndex, creatableClass } = style
  const { selectedEmbedKey } = source
  const defs = () => hostBreakpointDefs(reader.getState())
  // Writes target the picked selector's rule in the current context/state, and
  // create that rule on the first edit when it doesn't exist yet.
  const selectedRule = resolved?.selectedRule ?? null
  const createSelectedRule = (prop: string, value: string, important: boolean, selectorOverride?: string) => {
    // A Webflow-breakpoint context with no equivalent embed query yet writes into a
    // synthesized @media block; otherwise the embed's base or existing query block.
    const embedCtx = currentContext.embedAtContext
    const bpMedia = embedCtx == null && currentContext.breakpoint && currentContext.breakpoint !== baseBreakpoint(defs()).id
      ? mediaParamsForBreakpoint(currentContext.breakpoint, defs())
      : null
    // Write into the chosen embed when one is selected; otherwise the embed of a
    // matching rule in this context (or the first embed). The region is the anchor
    // rule's block when it lives in the target doc, else that doc's first block.
    const matched = model ? [...model.base, ...model.conditional].map((entry) => entry.rule) : []
    const inCtx = (rule: ParsedRule) => contextKeyOf(rule) === (embedCtx ?? '')
    const anchor = selectedEmbedKey
      ? (matched.find((rule) => rule.embedKey === selectedEmbedKey && inCtx(rule))
          ?? matched.find((rule) => rule.embedKey === selectedEmbedKey))
      : (matched.find(inCtx) ?? matched[0])
    const doc = selectedEmbedKey
      ? docByKey.get(selectedEmbedKey)
      : (anchor ? docByKey.get(anchor.embedKey) : [...docByKey.values()][0])
    const region = anchor && doc && anchor.embedKey === doc.source.key
      ? doc.regions[anchor.regionIndex]
      : doc?.regions[0]
    if (!doc || !region) { setStatus('No embed here to write to — add an HTML embed first.'); return }
    const fullSelector = selectorOverride ?? activeSelector
    const startedSelection = selectedRef.current
    void (async () => {
      setBusyBoth(true)
      setStatus('Saving…')
      // try/finally so `busy` always clears even if creating the rule / writing throws
      // (a stuck busy would disable every button in the panel).
      try {
      if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
        setStatus('Cancelled — selection changed.')
        return
      }
      const priorCss = snapshotRegionCss(region.root)
      let ok: boolean
      const typed = typedPathRef.current
      const typedNested = !!(typed && typed.selector === fullSelector && typed.ctx === (embedCtx ?? ''))
      // In-scope ordinary create (simple selector at a project breakpoint, including
      // base) goes through the compiled style model so the first override is not a
      // long-lived hand-authored twin the engine ignores (#794).
      const createRoute = routeCreateWrite({
        selector: fullSelector,
        breakpoint: currentContext.breakpoint,
        typedNested,
      })
      if (createRoute.path === 'model' && region.root) {
        writeModelValue(
          region.root,
          createRoute.selector,
          createRoute.breakpoint,
          createRoute.state,
          prop,
          { value, important },
          defs(),
        )
        ok = true
      } else if (typedNested && typed) {
        // Typed nested syntax → write real nested source into the embed.
        ok = createNestedRule(region, typed.path, prop, value, important)
        typedPathRef.current = null
      } else if (bpMedia) {
        ok = createRuleInMedia(region, bpMedia, fullSelector, prop, value, important)
      } else if (!embedCtx) {
        ok = createRuleAtRoot(region, fullSelector, prop, value, important)
      } else {
        const block = listAtRuleBlocks(region).find((b) => b.atContext.join(' › ') === embedCtx)
        ok = block
          ? createRuleInAtRule(block.node, fullSelector, prop, value, important)
          : createRuleInQuery(region, embedCtx, fullSelector, prop, value, important)
      }
      if (!ok) { setStatus('Nothing to save.'); return }
      if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
        restoreRegionCss(region.root, priorCss, postcss.parse)
        setStatus('Cancelled — selection changed.')
        return
      }
      const res = await writeEmbedDoc(reader, doc)
      await refreshDerived()
      if (!res.ok) {
        if (inComponentRef.current && !doc.source.fromComponent) {
          markPending(doc.source.key)
          setStatus('Held — this rule lives in the page, so the canvas shows it once you leave the component.')
          return
        }
        setSaveError(res.error)
        return
      }
      clearPending(doc.source.key)
      setStatus(`Added ${fullSelector}.`)
      } finally {
        setBusyBoth(false)
      }
    })()
  }
  // Add a just-typed query to the embed IMMEDIATELY as an empty block, so it persists and
  // reads back as a real context without waiting for the first property. `ctxKey` (wrap)
  // scaffolds a top-level `@query {}`; `path` (nest) scaffolds `selector { @query {} }`.
  // Targets the same embed createSelectedRule would; if there's no embed to write into
  // yet, it no-ops and the query stays a pending local context until the first edit.
  const writeEmptyContext = (path: NestStep[] | null, ctxKey: string | null) => {
    const matched = model ? [...model.base, ...model.conditional].map((entry) => entry.rule) : []
    const anchor = selectedEmbedKey
      ? matched.find((rule) => rule.embedKey === selectedEmbedKey)
      : matched[0]
    const doc = selectedEmbedKey
      ? docByKey.get(selectedEmbedKey)
      : (anchor ? docByKey.get(anchor.embedKey) : [...docByKey.values()][0])
    const region = anchor && doc && anchor.embedKey === doc.source.key
      ? doc.regions[anchor.regionIndex]
      : doc?.regions[0]
    if (!doc || !region) return // no embed here yet — keep it as a pending local context
    const startedSelection = selectedRef.current
    void (async () => {
      setBusyBoth(true)
      setStatus('Adding query…')
      // try/finally so a throw while scaffolding the query block can't leave `busy` stuck
      // true — that would wrongly disable every add button (transforms, shadows, …).
      try {
        if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
          setStatus('Cancelled — selection changed.')
          return
        }
        const priorCss = snapshotRegionCss(region.root)
        const ok = path ? ensureNestPath(region, path) : ctxKey ? ensureQueryBlock(region, ctxKey) : false
        if (!ok) { setStatus('Couldn’t add the query.'); return }
        if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
          restoreRegionCss(region.root, priorCss, postcss.parse)
          setStatus('Cancelled — selection changed.')
          return
        }
        await refreshDerived()
        const res = await writeEmbedDoc(reader, doc)
        if (!res.ok) {
          if (inComponentRef.current && !doc.source.fromComponent) {
            markPending(doc.source.key)
            setStatus('Held — this rule lives in the page, so the canvas shows it once you leave the component.')
            return
          }
          setSaveError(res.error)
          return
        }
        clearPending(doc.source.key)
        setStatus('Query added.')
      } finally {
        setBusyBoth(false)
      }
    })()
  }
  // Breakpoint a rule already lives in (base when unwrapped; null for custom queries).
  const ruleBreakpoint = (rule: ParsedRule): BreakpointId | null => {
    if (rule.atContext.length === 0) return baseBreakpoint(defs()).id
    return breakpointForAtContext(rule.atContext[rule.atContext.length - 1] ?? '', defs())
  }
  // Write a property to the embed for the picked selector — its existing rule, or a
  // new one. Also the fallback target when a native value won't apply.
  // When the panel is on Tablet but the selected rule is still Base (inherited),
  // create/update the tablet override instead of mutating Base (which would change
  // every width).
  const writeEmbedProp = (prop: string, value: string, important: boolean) => {
    if (selectedRule) {
      const ruleBp = ruleBreakpoint(selectedRule)
      if (currentContext.breakpoint && ruleBp && ruleBp !== currentContext.breakpoint) {
        createSelectedRule(prop, value, important)
        return
      }
      onSetProp(selectedRule, prop, value, important)
    } else {
      createSelectedRule(prop, value, important)
    }
  }
  // Native edits go to the picked class style. Webflow accepts nearly any
  // property/value (storing unsupported ones as custom properties), so "regular"
  // and "custom property" are one call; we verify it actually applied and, if not,
  // move the property to custom code (an embed) — the try-native-else-custom-code chain.
  const nativeHandle = () => (nativeModel && selectedNativeIndex != null ? nativeModel.styles[selectedNativeIndex].style : null)
  // Where a property's edit goes: the layer that currently holds its editable
  // value (native when the class sets it, the picked embed when it fell back);
  // a brand-new property defaults to native-first when the selection allows it.
  const propLayer = (prop: string): SourceKey => {
    // Transitions have no native Designer API — always write them to the embed.
    if (EMBED_ONLY_PROPS.has(prop)) return 'embed'
    // A custom query can't be written natively — always target the embed there.
    if (!nativeContextOk) return 'embed'
    const r = resolved?.props.get(prop)
    if (r?.source === 'selected' && r.selectedOrigin) return r.selectedOrigin
    return canNative ? 'native' : 'embed'
  }
  // Webflow's native API rejects hsl()/hsla(), so a value on its way THERE is
  // normalized to rgb. Only there: this used to run on every write, which meant
  // CSS written to a file or an embed — everything, in this app, where native
  // styling is not available at all — could never come out as `hsl(…)`. Picking
  // HSL in the colour picker changed the numbers on screen and left `rgb(224, 4,
  // 4)` in the file, because the notation was converted back out on the way
  // past.
  const nativeSetOrFallback = (index: number, prop: string, value: string, important: boolean) => {
    value = hslaToRgba(value)
    void runNativeOp(async () => {
      let applied = false
      let reason = ''
      setNativeFallback(null) // clear any prior fallback notice as this edit begins
      try {
        setBusyBoth(true)
        setStatus('Saving…')
        const res = await applyNativePropertyAt(selectedRef.current, nativeWriteTargetAt(index), prop, value, optionsFor(currentContext, stateKey, defs()))
        applied = res.applied
        reason = res.error ?? ''
      } catch (error) {
        reason = error instanceof Error ? error.message : String(error)
      } finally {
        // The busy flag disables every control — it must always clear, even if the
        // Designer call hangs or throws, or the panel freezes.
        setBusyBoth(false)
      }
      if (applied) { await refreshNative(); setStatus('Saved to Webflow class style.'); return }
      // The failed native write may have left a COERCED value on the class — Webflow
      // stores an unparseable calc()/function as `0` rather than nothing — which would
      // shadow the embed value we're about to write (e.g. width stuck at 0px). Clear it
      // first so only the embed declaration applies. Best-effort: a no-op when Webflow
      // stored nothing (the common drop case).
      try {
        setBusyBoth(true)
        await removeNativePropertyAt(selectedRef.current, nativeWriteTargetAt(index), [prop], optionsFor(currentContext, stateKey, defs()))
      } catch { /* best-effort cleanup */ } finally {
        setBusyBoth(false)
      }
      setStatus(`Couldn’t set ${prop} as a Webflow style${reason ? ` (${reason})` : ''} — moving it to an embed.`)
      // The status line isn't rendered, so surface the reason inline — otherwise the
      // fall-through to an embed is invisible and looks like "it always writes code".
      setNativeFallback(`Webflow wouldn’t apply ${prop} to this class natively${reason ? ` (${reason})` : ''} — saved it to the embed instead.`)
      writeEmbedProp(prop, value, important)
    })
  }
  // First edit on a class that has no base Style yet: create the base class in
  // Webflow, write the property, then refresh (subsequent edits use the normal
  // native path once the style resolves). Falls back to an embed if creation fails.
  const nativeCreateAndSet = (className: string, prop: string, value: string, important: boolean) => {
    value = hslaToRgba(value) // see nativeSetOrFallback
    void runNativeOp(async () => {
      let applied = false
      let created = false
      let reason = ''
      setNativeFallback(null)
      try {
        setBusyBoth(true)
        setStatus('Creating Webflow class…')
        const res = await applyNativeToNewBaseClass(selectedRef.current, className, prop, value, optionsFor(currentContext, stateKey, defs()))
        applied = res.applied
        created = res.applied
        reason = res.error ?? ''
        // The class already exists — almost always because the edit landed before the
        // native scan finished, so we didn't yet know `.className` was a real Webflow
        // class (nativeIndex was null → it looked creatable). Recover by re-reading and
        // writing to the existing base class instead of wrongly spilling into an embed.
        if (!applied && /duplicate/i.test(reason)) {
          await refreshNative()
          const idx = nativeModelRef.current?.styles.findIndex(
            (s) => !s.isCombo && s.namePath.length === 1 && s.className === className) ?? -1
          if (idx >= 0) {
            const retry = await applyNativePropertyAt(selectedRef.current, nativeWriteTargetAt(idx), prop, value, optionsFor(currentContext, stateKey, defs()))
            applied = retry.applied
            created = false
            reason = retry.error ?? ''
          }
        }
      } catch (error) {
        reason = error instanceof Error ? error.message : String(error)
      } finally {
        setBusyBoth(false)
      }
      if (applied) {
        await refreshNative()
        setStatus(created ? `Created Webflow class .${className}.` : 'Saved to Webflow class style.')
        return
      }
      setStatus(`Couldn’t create .${className} as a Webflow class${reason ? ` (${reason})` : ''} — moving it to an embed.`)
      setNativeFallback(`Webflow wouldn’t create .${className} as a class${reason ? ` (${reason})` : ''} — saved it to the embed instead.`)
      writeEmbedProp(prop, value, important)
    })
  }
  // First edit with no chip selected: pick a default target — the element's first
  // applied Webflow class (edit it natively), else its tag (edit it in an embed) —
  // select it for the UI and return the route to write THIS edit to (state won't
  // update in time). null → nothing to style.
  const autoSelectForEdit = (): { native: number } | { embedSelector: string } | null => {
    const model = nativeModelRef.current
    const base = model?.styles.find((style) => style.applied)
    if (base) {
      selectActiveSelector(`.${base.className}`)
      return { native: model!.styles.indexOf(base) }
    }
    const tag = snapshot?.tag
    if (tag) {
      selectActiveSelector(tag)
      return { embedSelector: tag }
    }
    return null
  }
  const setProp = (prop: string, value: string, important: boolean) => {
    // A gap or a padding cannot go below zero. Here rather than in the fields
    // themselves: a value reaches this point from a typed edit, an arrow step, a
    // drag, a variable pick and the add-property row, and a rule enforced in one
    // field is a rule the other four ways around it don't have.
    value = clampNonNegative(prop, value)
    // A commit is the new baseline: whatever a live write overwrote on the way here is
    // no longer what "revert" should restore.
    liveOriginRef.current.delete(prop)
    if (!activeSelector) {
      const route = autoSelectForEdit()
      if (route && 'native' in route) { nativeSetOrFallback(route.native, prop, value, important); return }
      if (route && 'embedSelector' in route) { createSelectedRule(prop, value, important, route.embedSelector); return }
      setStatus('Nothing to style here — add a class in Webflow first.')
      return
    }
    if (propLayer(prop) === 'native') {
      if (selectedNativeIndex != null) { nativeSetOrFallback(selectedNativeIndex, prop, value, important); return }
      if (creatableClass) { nativeCreateAndSet(creatableClass, prop, value, important); return }
    }
    writeEmbedProp(prop, value, important)
  }
  const clearProp = (prop: string | string[]) => {
    const props = Array.isArray(prop) ? prop : [prop]
    props.forEach((p) => liveOriginRef.current.delete(p)) // clearing is a commit too
    const nativeProps = props.filter((p) => propLayer(p) === 'native')
    const embedProps = props.filter((p) => propLayer(p) === 'embed')
    if (nativeProps.length && selectedNativeIndex != null) {
      void nativeClearAt(selectedNativeIndex, nativeProps, optionsFor(currentContext, stateKey, defs()))
    }
    if (embedProps.length && selectedRule) onClearProp(selectedRule, embedProps)
  }
  // Abandon the live writes for `prop` and put back what they overwrote — the dropdown
  // hover-scrub's counterpart to liveSetProp (closing the list without picking).
  const revertProp = (prop: string) => {
    if (propLayer(prop) === 'native' || !selectedRule) return
    onRevertProp(selectedRule, prop)
  }
  const liveSetProp = (prop: string, value: string | null, important: boolean) => {
    // `null` = abandon this property's live writes and put back what they overwrote —
    // the hover-scrub's counterpart (a dropdown closed without picking, a field's edit
    // cancelled). Nothing to undo if no live write happened.
    if (value === null) { revertProp(prop); return }
    value = clampNonNegative(prop, value)
    // Don't push half-typed / invalid values live: Webflow's native API errors on
    // them and gets stuck. Keep the last valid value applied until a complete valid
    // one is typed; the blur commit still runs authoritatively.
    if (!isSupportedCssValue(prop, value)) return
    if (!activeSelector) {
      // Select the default target so the blur commit + later edits land on it; live-
      // preview natively when it's a class (an embed rule doesn't exist yet to scrub).
      const route = autoSelectForEdit()
      if (route && 'native' in route) {
        const handle = nativeModelRef.current?.styles[route.native]?.style
        if (handle) nativeLiveSet(handle, prop, hslaToRgba(value), optionsFor(currentContext, stateKey, defs()))
      }
      return
    }
    if (propLayer(prop) === 'native') {
      const handle = nativeHandle()
      if (handle) { nativeLiveSet(handle, prop, hslaToRgba(value), optionsFor(currentContext, stateKey, defs())); return }
    }
    // Don't live-mutate a Base rule while editing at Tablet — the blur commit
    // creates the breakpoint override; previewing into Base would change every width.
    // Surface feedback instead of a silent no-op (#795).
    if (selectedRule) {
      const ruleBp = ruleBreakpoint(selectedRule)
      const mismatch = !!(currentContext.breakpoint && ruleBp && ruleBp !== currentContext.breakpoint)
      const liveRoute = routeLiveWrite({
        modelEligible: true, // ownership decided inside onLiveSetProp via modelEditContext
        breakpointMismatch: mismatch,
        groupedSplittable: false,
      })
      if (liveRoute.path === 'suppress') {
        setStatus(liveSuppressMessage(liveRoute.reason))
        return
      }
      const result = onLiveSetProp(selectedRule, prop, value, important)
      if (result === 'suppress-grouped') setStatus(liveSuppressMessage('grouped-selector'))
    }
  }

  return { selectedRule, setProp, clearProp, liveSetProp, writeEmptyContext }
}
