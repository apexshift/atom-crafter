// consumer: style-panel style writes — ordinary edits go to the Style surface
// (project stylesheet / `<style>` block) via create + model/AST commit (#797).
// setProp / clearProp / liveSetProp are what every style section calls through
// StylePanelContext. There is no native class-style write path.
import postcss from 'postcss'
import { clampNonNegative } from './lib/css-properties'
import { contextKeyOf } from './lib/resolved'
import { baseBreakpoint, breakpointForAtContext, mediaParamsForBreakpoint } from './lib/native-styles'
import { hostBreakpointDefs } from './lib/host-breakpoint-defs'
import { createRuleAtRoot, createRuleInAtRule, createNestedRule, createRuleInMedia, createRuleInQuery, ensureNestPath, ensureQueryBlock, listAtRuleBlocks, type NestStep } from './lib/css'
import { replaceStyleDoc, writeStyleDoc, type StyleDoc } from './lib/embed-sources'
import { writeModelValue, writeNestModelValue } from './lib/style-model'
import { commitSeveralElementEdits, oneStyleEdit, pairSheetUndo, planElementClassWrite, styleWriteTarget } from './lib/cascadeWrite'
import { companionRestore, type StyleCompanion } from './lib/settleBrokenClass'
import { findNode, propText } from './lib/host'
import { useSelectionStore } from '../../client/selection/useSelectionStore'
import { ensureElementStyleDoc, isElementStyleDoc } from './lib/elementStyleDoc'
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
import type { StyleScanState } from './useEmbedScan'
import type { RuleEdits } from './useRuleEdits'
import type { SelectorChoice } from './useSelectorChoice'
import type { StyleContexts } from './useStyleContexts'
import type { ResolvedStyleState } from './useResolvedStyle'
import type { StyleSourceState } from './useEmbedSource'

function styleSheetUndo(doc: StyleDoc, before: string, after: string, companion: StyleCompanion | null) {
  const element = {
    undo: () => replaceStyleDoc(doc, before),
    redo: () => replaceStyleDoc(doc, after),
  }
  if (!companion) return element
  return pairSheetUndo(element, {
    undo: companionRestore(companion, 'undo'),
    redo: companionRestore(companion, 'redo'),
  })
}

async function revertCompanion(companion: StyleCompanion | null): Promise<void> {
  if (!companion) return
  await companionRestore(companion, 'undo')()
}

// Whether a value is one the property will actually accept (via CSS.supports).
// Gates LIVE writes so a half-typed / invalid value is never pushed to the canvas.
// var()/custom props pass; fails open only when CSS.supports is unavailable.
function isSupportedCssValue(prop: string, value: string): boolean {
  const v = value.trim()
  if (!v) return false
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return true
  try { return CSS.supports(prop, v) } catch { return false }
}

export function useStyleWrites({ reader, save, scan, target, native: _native, nativeStyles: _nativeStyles, edits, choice, contexts, style, source, onEnsureElementImport }: {
  reader: HostReader
  save: Pick<SaveState, 'setStatus' | 'setBusyBoth' | 'setSaveError' | 'markPending' | 'clearPending'>
  scan: Pick<StyleScanState, 'docByKey' | 'refreshDerived' | 'inComponentRef' | 'selectedRef'>
  target: Pick<EditTarget, 'typedPathRef'>
  native: NativeModelState
  nativeStyles: NativeStyles
  edits: Pick<RuleEdits, 'onSetProp' | 'onClearProp' | 'onPatchProps' | 'onRevertProp' | 'onLiveSetProp' | 'liveOriginRef'>
  choice: Pick<SelectorChoice, 'model' | 'activeSelector' | 'editSelector' | 'selectActiveSelector' | 'pendingElement' | 'elementState' | 'takenClasses' | 'snapshot' | 'chipHome'>
  contexts: Pick<StyleContexts, 'currentContext'>
  style: Pick<ResolvedStyleState, 'resolved'>
  source: Pick<StyleSourceState, 'selectedEmbedKey'>
  onEnsureElementImport?: () => void
}) {
  const { setStatus, setBusyBoth, setSaveError, markPending, clearPending } = save
  const { docByKey, refreshDerived, inComponentRef, selectedRef } = scan
  const { typedPathRef } = target
  const { onSetProp, onClearProp, onPatchProps, onRevertProp, onLiveSetProp, liveOriginRef } = edits
  const { model, activeSelector, editSelector, selectActiveSelector, pendingElement, elementState, takenClasses, snapshot, chipHome } = choice
  const { currentContext } = contexts
  const { resolved } = style
  const { selectedEmbedKey } = source
  const defs = () => hostBreakpointDefs(reader.getState())
  // Writes target the picked selector's rule in the current context/state, and
  // create that rule on the first edit when it doesn't exist yet.
  const selectedRule = resolved?.selectedRule ?? null
  // One create + one save for one or more declarations (linked sides, axis migrate).
  const createSelectedRuleEntries = (
    entries: ReadonlyArray<{ prop: string; value: string; important: boolean }>,
    selectorOverride?: string,
  ) => {
    if (!entries.length) return
    // A project-breakpoint context with no equivalent media query yet writes into a
    // synthesized @media block; otherwise the Style surface base or existing query.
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
    const fullSelector = selectorOverride ?? activeSelector
    const startedSelection = selectedRef.current
    const embedCtxEarly = currentContext.embedAtContext
    const typedEarly = typedPathRef.current
    const typedNestedEarly = !!(typedEarly && typedEarly.selector === fullSelector && typedEarly.ctx === (embedCtxEarly ?? ''))
    const createRouteEarly = routeCreateWrite({
      selector: fullSelector,
      breakpoint: currentContext.breakpoint,
      typedNested: typedNestedEarly,
    })
    const elementCreate = createRouteEarly.path === 'model' && styleWriteTarget(fullSelector) === 'element' && !isElementStyleDoc(doc)
    if (!elementCreate && (!doc || !region)) { setStatus('No Style surface here to write to — add a stylesheet or style block first.'); return }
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
      if (elementCreate && createRouteEarly.path === 'model') {
        const elementDoc = await ensureElementStyleDoc(reader, docByKey)
        const elementRoot = elementDoc?.regions[0]?.root
        if (!elementDoc || !elementRoot) { setStatus('Could not write the element stylesheet.'); return }
        const priorElement = snapshotRegionCss(elementRoot)
        onEnsureElementImport?.()
        for (const entry of entries) {
          const value = clampNonNegative(entry.prop, entry.value)
          writeModelValue(
            elementRoot,
            createRouteEarly.selector,
            createRouteEarly.breakpoint,
            createRouteEarly.state,
            entry.prop,
            { value, important: entry.important },
            defs(),
          )
        }
        if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
          restoreRegionCss(elementRoot, priorElement, postcss.parse)
          setStatus('Cancelled — selection changed.')
          return
        }
        const elementRes = await writeStyleDoc(reader, elementDoc)
        await refreshDerived()
        if (!elementRes.ok) { setSaveError(elementRes.error); return }
        setStatus(`Added ${fullSelector}.`)
        return
      }
      if (!doc || !region) { setStatus('No Style surface here to write to — add a stylesheet or style block first.'); return }
      const priorCss = snapshotRegionCss(region.root)
      let ok = false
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
      for (const entry of entries) {
        const { prop, important } = entry
        const value = clampNonNegative(prop, entry.value)
        let oneOk: boolean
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
          oneOk = true
        } else if (typedNested && typed && region.root && currentContext.breakpoint) {
          writeNestModelValue(region.root, typed.path, currentContext.breakpoint, prop, { value, important }, defs())
          oneOk = true
        } else if (typedNested && typed) {
          // A nest under a custom query stays on the AST path. It is not a flat rule.
          oneOk = createNestedRule(region, typed.path, prop, value, important)
        } else if (bpMedia) {
          oneOk = createRuleInMedia(region, bpMedia, fullSelector, prop, value, important)
        } else if (!embedCtx) {
          oneOk = createRuleAtRoot(region, fullSelector, prop, value, important)
        } else {
          const block = listAtRuleBlocks(region).find((b) => b.atContext.join(' › ') === embedCtx)
          oneOk = block
            ? createRuleInAtRule(block.node, fullSelector, prop, value, important)
            : createRuleInQuery(region, embedCtx, fullSelector, prop, value, important)
        }
        if (oneOk) ok = true
      }
      if (!ok) { setStatus('Nothing to save.'); return }
      if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
        restoreRegionCss(region.root, priorCss, postcss.parse)
        setStatus('Cancelled — selection changed.')
        return
      }
      const res = await writeStyleDoc(reader, doc)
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
  const createSelectedRule = (props: string | string[], value: string, important: boolean, selectorOverride?: string) => {
    const propList = Array.isArray(props) ? props : [props]
    createSelectedRuleEntries(propList.map((prop) => ({ prop, value, important })), selectorOverride)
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
        const res = await writeStyleDoc(reader, doc)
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
  const writeEmbedProp = (props: string | string[], value: string, important: boolean) => {
    if (selectedRule) {
      const ruleBp = ruleBreakpoint(selectedRule)
      if (currentContext.breakpoint && ruleBp && ruleBp !== currentContext.breakpoint) {
        createSelectedRule(props, value, important)
        return
      }
      onSetProp(selectedRule, props, value, important)
    } else {
      createSelectedRule(props, value, important)
    }
  }
  // First edit with no chip selected: pick a default CSS selector — the element's
  // first class, else its tag — so the Style surface write has a target (#797).
  const autoSelectForEdit = (): { embedSelector: string } | null => {
    if (!editSelector) return null
    selectActiveSelector(editSelector)
    return { embedSelector: editSelector }
  }
  const commitMinted = (entries: ReadonlyArray<{ prop: string; value: string; important: boolean }>) => {
    const plan = planElementClassWrite({
      classes: snapshot?.classes ?? [],
      taken: takenClasses,
      state: elementState,
      live: false,
    })
    if (plan.action !== 'write' || !plan.minted) return
    const minted = plan.minted
    const nodeId = reader.getState().selectedId
    const startedSelection = selectedRef.current
    void (async () => {
      setBusyBoth(true)
      setStatus('Saving…')
      try {
        if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
          setStatus('Cancelled — selection changed.')
          return
        }
        const elementDoc = await ensureElementStyleDoc(reader, docByKey)
        const elementRoot = elementDoc?.regions[0]?.root
        if (!elementDoc || !elementRoot) {
          setStatus('Could not write the element stylesheet.')
          return
        }
        const before = elementDoc.code
        const breakpoint = currentContext.breakpoint ?? baseBreakpoint(defs()).id
        onEnsureElementImport?.()
        for (const entry of entries) {
          writeModelValue(
            elementRoot,
            plan.selector,
            breakpoint,
            plan.state,
            entry.prop,
            { value: clampNonNegative(entry.prop, entry.value), important: entry.important },
            defs(),
          )
        }
        if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
          restoreRegionCss(elementRoot, before, postcss.parse)
          setStatus('Cancelled — selection changed.')
          return
        }
        const elementRes = await writeStyleDoc(reader, elementDoc, false, false)
        if (!elementRes.ok) {
          setSaveError(elementRes.error)
          return
        }
        if (shouldCancelStaleWrite(startedSelection, selectedRef.current) || !nodeId) {
          await replaceStyleDoc(elementDoc, before)
          await revertCompanion(elementRes.companion)
          setStatus('Cancelled — selection changed.')
          return
        }
        const after = elementDoc.code
        reader.getState().addClass?.(minted, {
          nodeId,
          label: 'Edit styles',
          extendUndo: (edit) => oneStyleEdit(edit, styleSheetUndo(elementDoc, before, after, elementRes.companion)),
        })
        await refreshDerived()
        setStatus(`Added ${plan.selector}${plan.state}.`)
      } finally {
        setBusyBoth(false)
      }
    })()
  }
  const elementSubjects = () => {
    if (chipHome !== 'element' || useSelectionStore.getState().pseudoScope) return []
    const nodes = reader.getState().nodes
    return useSelectionStore.getState().selectedIds.flatMap((id) => {
      const node = findNode(nodes, id)
      if (!node || node.kind !== 'element') return []
      return [{ nodeId: id, classes: propText(node, 'class').split(/\s+/).filter(Boolean) }]
    })
  }
  const commitSeveral = (entries: ReadonlyArray<{ prop: string; value: string; important: boolean }>) => {
    const elements = elementSubjects()
    if (elements.length < 2 || !entries.length) return false
    const startedSelection = selectedRef.current
    void (async () => {
      setBusyBoth(true)
      setStatus('Saving…')
      try {
        if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
          setStatus('Cancelled — selection changed.')
          return
        }
        const elementDoc = await ensureElementStyleDoc(reader, docByKey)
        const region = elementDoc?.regions[0]
        if (!elementDoc || !region) {
          setStatus('Could not write the element stylesheet.')
          return
        }
        const before = elementDoc.code
        const result = commitSeveralElementEdits({
          css: before,
          elements,
          taken: takenClasses,
          state: elementState,
          breakpoint: currentContext.breakpoint ?? baseBreakpoint(defs()).id,
          props: entries.map((entry) => ({
            prop: entry.prop,
            value: { value: clampNonNegative(entry.prop, entry.value), important: entry.important },
          })),
          defs: defs(),
          live: false,
        })
        if (!result.changed) {
          setStatus('Nothing to save.')
          return
        }
        if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
          setStatus('Cancelled — selection changed.')
          return
        }
        region.root = postcss.parse(result.css)
        region.css = result.css
        onEnsureElementImport?.()
        const mints = result.writes.flatMap((write) => (
          write.minted ? [{ nodeId: write.nodeId, className: write.minted }] : []
        ))
        const elementRes = await writeStyleDoc(reader, elementDoc, false, false)
        if (!elementRes.ok) {
          setSaveError(elementRes.error)
          return
        }
        const after = elementDoc.code
        if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
          await replaceStyleDoc(elementDoc, before)
          await revertCompanion(elementRes.companion)
          setStatus('Cancelled — selection changed.')
          return
        }
        if (after === before && !elementRes.companion) {
          setStatus('Nothing to save.')
          return
        }
        const sheet = styleSheetUndo(elementDoc, before, after, elementRes.companion)
        if (mints.length > 0) {
          reader.getState().addOwnClasses?.(mints, {
            label: 'Edit styles',
            extendUndo: (edit) => oneStyleEdit(edit, sheet),
          })
        } else {
          reader.getState().recordUndo?.({
            label: `Edit styles (${elementDoc.source.label})`,
            undo: sheet.undo,
            redo: sheet.redo,
          })
        }
        await refreshDerived()
        setStatus(`Added ${result.writes.map((write) => write.selector).join(', ')}.`)
      } finally {
        setBusyBoth(false)
      }
    })()
    return true
  }
  // `prop` may be a list (linked spacing sides) — one write so concurrent saves
  // cannot race and keep only the last property.
  const setProp = (prop: string | string[], value: string, important: boolean) => {
    const props = Array.isArray(prop) ? prop : [prop]
    // A gap or a padding cannot go below zero. Here rather than in the fields
    // themselves: a value reaches this point from a typed edit, an arrow step, a
    // drag, a variable pick and the add-property row, and a rule enforced in one
    // field is a rule the other four ways around it don't have.
    value = clampNonNegative(props[0] ?? '', value)
    // A commit is the new baseline: whatever a live write overwrote on the way here is
    // no longer what "revert" should restore.
    props.forEach((p) => liveOriginRef.current.delete(p))
    if (commitSeveral(props.map((prop) => ({ prop, value, important })))) return
    if (!activeSelector) {
      if (pendingElement) {
        commitMinted(props.map((prop) => ({ prop, value, important })))
        return
      }
      const route = autoSelectForEdit()
      if (route) { createSelectedRule(props, value, important, route.embedSelector); return }
      setStatus('Nothing to style here — select an element with a class or tag.')
      return
    }
    writeEmbedProp(props, value, important)
  }
  const clearProp = (prop: string | string[]) => {
    const props = Array.isArray(prop) ? prop : [prop]
    props.forEach((p) => liveOriginRef.current.delete(p)) // clearing is a commit too
    if (selectedRule) onClearProp(selectedRule, props)
  }
  // Mixed set + clear in one save (physical ↔ logical spacing migrate).
  const patchProps = (
    sets: ReadonlyArray<{ prop: string; value: string; important: boolean }>,
    clear: readonly string[] = [],
  ) => {
    const writes = sets.map((entry) => ({
      ...entry,
      value: clampNonNegative(entry.prop, entry.value),
    }))
    for (const entry of writes) liveOriginRef.current.delete(entry.prop)
    for (const prop of clear) liveOriginRef.current.delete(prop)
    if (!writes.length && !clear.length) return
    if (writes.length && clear.length === 0 && commitSeveral(writes)) return
    if (!activeSelector) {
      if (pendingElement) { commitMinted(writes); return }
      const route = autoSelectForEdit()
      if (route) { createSelectedRuleEntries(writes, route.embedSelector); return }
      setStatus('Nothing to style here — select an element with a class or tag.')
      return
    }
    if (selectedRule) {
      const ruleBp = ruleBreakpoint(selectedRule)
      if (currentContext.breakpoint && ruleBp && ruleBp !== currentContext.breakpoint) {
        createSelectedRuleEntries(writes)
        return
      }
      onPatchProps(selectedRule, writes, clear)
      return
    }
    createSelectedRuleEntries(writes)
  }
  // Abandon the live writes for `prop` and put back what they overwrote — the dropdown
  // hover-scrub's counterpart to liveSetProp (closing the list without picking).
  const revertProp = (prop: string | string[]) => {
    if (!selectedRule) return
    const props = Array.isArray(prop) ? prop : [prop]
    props.forEach((p) => onRevertProp(selectedRule, p))
  }
  const liveSetProp = (
    prop: string | string[],
    value: string | null,
    important: boolean,
    clear: readonly string[] = [],
  ) => {
    const props = Array.isArray(prop) ? prop : [prop]
    // `null` = abandon this property's live writes and put back what they overwrote —
    // the hover-scrub's counterpart (a dropdown closed without picking, a field's edit
    // cancelled). Nothing to undo if no live write happened.
    if (value === null) { revertProp(props); return }
    if (elementSubjects().length > 1) return
    if (pendingElement) return
    value = clampNonNegative(props[0] ?? '', value)
    // Don't push half-typed / invalid values live. Keep the last valid value until a
    // complete valid one is typed; the blur commit still runs authoritatively.
    if (!isSupportedCssValue(props[0] ?? '', value)) return
    if (!activeSelector) {
      // Select the default target so the blur commit + later edits land on it.
      // Live preview needs an existing rule; first create happens on commit.
      if (editSelector) autoSelectForEdit()
      return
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
      const result = onLiveSetProp(selectedRule, props, value, important, clear)
      if (result === 'suppress-grouped') setStatus(liveSuppressMessage('grouped-selector'))
    }
  }

  return { selectedRule, setProp, clearProp, patchProps, liveSetProp, writeEmptyContext }
}
