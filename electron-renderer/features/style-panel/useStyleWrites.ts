// consumer: style-panel style writes — ordinary edits go to the Style surface
// (project stylesheet / `<style>` block) via create + model/AST commit (#797).
// setProp / clearProp / liveSetProp are what every style section calls through
// StylePanelContext. There is no native class-style write path.
import postcss from 'postcss'
import { useRef } from 'react'
import { clampNonNegative } from './lib/css-properties'
import { contextKeyOf } from './lib/resolved'
import { baseBreakpoint, breakpointForAtContext, mediaParamsForBreakpoint } from './lib/native-styles'
import { hostBreakpointDefs } from './lib/host-breakpoint-defs'
import { createRuleAtRoot, createRuleInAtRule, createNestedRule, createRuleInMedia, createRuleInQuery, ensureNestPath, ensureQueryBlock, listAtRuleBlocks, type NestStep } from './lib/css'
import { elementSheetDoc, extendWithStyleWrite, writeStyleDoc, type StyleDoc } from './lib/embed-sources'
import { elementSheetPath } from '../../../shared/elementClass.ts'
import { elementTargets, type ElementTarget } from './lib/element-chip'
import { clearProps, writeModelValue, writeNestModelValue } from './lib/style-model'
import { inWriteScope } from './lib/css-layers'
import { brokenElementRules, moveBrokenElementRules, sharedStyleTarget } from './lib/broken-element-classes'
import {
  liveSuppressMessage,
  restoreRegionCss,
  routeCreateWrite,
  elementClassTarget,
  routeLiveWrite,
  shouldCancelStaleWrite,
  snapshotRegionCss,
} from './lib/style-write'
import type { BreakpointId, ParsedRule, StyleRegion } from './lib/types'
import type { UndoCommand } from './lib/host'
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

// Whether a value is one the property will actually accept (via CSS.supports).
// Gates LIVE writes so a half-typed / invalid value is never pushed to the canvas.
// var()/custom props pass; fails open only when CSS.supports is unavailable.
function isSupportedCssValue(prop: string, value: string): boolean {
  const v = value.trim()
  if (!v) return false
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return true
  try { return CSS.supports(prop, v) } catch { return false }
}

type WriteAt = { rule: ParsedRule | null; matched: ParsedRule[] }

export function useStyleWrites({ reader, save, scan, target, native: _native, nativeStyles: _nativeStyles, edits, choice, contexts, style, source }: {
  reader: HostReader
  save: SaveState
  scan: StyleScanState
  target: EditTarget
  /** Unused — native class-style writes were retired (#797). Kept so EmbedEditor wiring stays stable; file/hook Embed* names deferred to #802. */
  native: NativeModelState
  nativeStyles: NativeStyles
  edits: RuleEdits
  choice: SelectorChoice
  contexts: StyleContexts
  style: ResolvedStyleState
  source: StyleSourceState
}) {
  const { setStatus, setBusyBoth, setSaveError, markPending, clearPending } = save
  const { docByKey, refreshDerived, inComponentRef, selectedRef } = scan
  const { typedPathRef } = target
  const { onSetProp, onClearProp, onPatchProps, onRevertProp, onLiveSetProp, liveOriginRef } = edits
  const { model, activeSelector, editSelector, selectActiveSelector, mintForEdit } = choice
  const { currentContext } = contexts
  const { resolved } = style
  const { selectedEmbedKey } = source
  const defs = () => hostBreakpointDefs(reader.getState())
  // Writes target the picked selector's rule in the current context/state, and
  // create that rule on the first edit when it doesn't exist yet.
  const selectedRule = resolved?.selectedRule ?? null
  const preLiveSheetRef = useRef<{ key: string; code: string } | null>(null)
  const sweepBrokenElementRules = (): Promise<((rule: ParsedRule) => ParsedRule) | null> | null => {
    const projectPath = reader.getState().projectPath
    if (!projectPath) return null
    const sheetPath = elementSheetPath(projectPath)
    const sheet = [...docByKey.values()].find((doc) => doc.source.origin.kind === 'file' && doc.source.origin.path === sheetPath)
    const sheetRoot = sheet?.regions[0]?.root
    if (!sheet || !sheetRoot || !brokenElementRules(sheetRoot).length) return null
    const shared = sharedStyleTarget(docByKey.values(), projectPath, selectedEmbedKey)
    const sharedRoot = shared?.regions[0]?.root
    if (!shared || !sharedRoot || shared.source.origin.kind !== 'file') return null
    const sharedPath = shared.source.origin.path
    const sheetBefore = sheet.code
    const sharedBefore = shared.code
    const names = moveBrokenElementRules(sheetRoot, sharedRoot).map((name) => `.${name}`)
    const persist = async (): Promise<string | null> => {
      const wroteShared = await writeStyleDoc(reader, shared, false, false)
      if (!wroteShared.ok) return wroteShared.error
      const wroteSheet = await writeStyleDoc(reader, sheet, false, false)
      if (wroteSheet.ok) return null
      restoreRegionCss(sharedRoot, sharedBefore, postcss.parse)
      await writeStyleDoc(reader, shared, false, false)
      return wroteSheet.error
    }
    return (async () => {
      setBusyBoth(true)
      try {
        const error = await persist()
        if (error !== null) {
          restoreRegionCss(sheetRoot, sheetBefore, postcss.parse)
          restoreRegionCss(sharedRoot, sharedBefore, postcss.parse)
          await refreshDerived()
          setSaveError(error)
          return null
        }
        const move: UndoCommand = { label: `Move ${names.join(', ')} to shared styles`, undo: () => {}, redo: () => {} }
        const host = reader.getState()
        host.recordUndo?.(extendWithStyleWrite(sheet, sheetPath, sheetBefore, sheet.code)(
          extendWithStyleWrite(shared, sharedPath, sharedBefore, shared.code)(move),
        ))
        host.notify?.(`Moved ${names.join(', ')} to ${shared.source.label}. ${names.length === 1 ? 'It is now a shared class.' : 'They are now shared classes.'}`)
        await refreshDerived()
        return (rule) => (rule.node.root() === sharedRoot ? { ...rule, embedKey: shared.source.key, regionIndex: 0 } : rule)
      } finally {
        setBusyBoth(false)
      }
    })()
  }
  const committed = (write: (at: WriteAt) => void) => {
    const at: WriteAt = { rule: selectedRule, matched: model ? [...model.base, ...model.conditional].map((entry) => entry.rule) : [] }
    const swept = sweepBrokenElementRules()
    if (!swept) { write(at); return }
    void swept.then((relocate) => {
      if (relocate) write({ rule: at.rule && relocate(at.rule), matched: at.matched.map(relocate) })
    })
  }
  // One create + one save for one or more declarations (linked sides, axis migrate).
  const createSelectedRuleEntries = (
    entries: ReadonlyArray<{ prop: string; value: string; important: boolean }>,
    matched: readonly ParsedRule[],
    selectorOverride?: string,
    clear: readonly string[] = [],
  ) => {
    if (!entries.length && !clear.length) return
    // A project-breakpoint context with no equivalent media query yet writes into a
    // synthesized @media block; otherwise the Style surface base or existing query.
    const embedCtx = currentContext.embedAtContext
    const bpMedia = embedCtx == null && currentContext.breakpoint && currentContext.breakpoint !== baseBreakpoint(defs()).id
      ? mediaParamsForBreakpoint(currentContext.breakpoint, defs())
      : null
    // Write into the chosen embed when one is selected; otherwise the embed of a
    // matching rule in this context (or the first embed). The region is the anchor
    // rule's block when it lives in the target doc, else that doc's first block.
    const fullSelector = selectorOverride ?? activeSelector
    const host = reader.getState()
    const sheetClass = elementClassTarget(fullSelector)
    const sheetProject = host.projectPath && sheetClass ? host.projectPath : null
    const targets: ElementTarget[] = sheetClass && host.selectedId
      ? elementTargets(host.nodes, host.selectedIds, { nodeId: host.selectedId, className: sheetClass }, new Set([...host.projectClasses, ...host.markupClasses]), host.acceptsClass)
          .filter((t) => entries.length > 0 || !t.minted)
      : []
    const selectors = sheetClass && targets.length
      ? targets.map((t) => fullSelector.replace(`.${sheetClass}`, `.${t.className}`))
      : [fullSelector]
    let doc: StyleDoc | undefined
    let region: StyleRegion | undefined
    if (sheetProject) {
      doc = elementSheetDoc(docByKey.values(), sheetProject)
      region = doc.regions[0]
    } else {
      const inCtx = (rule: ParsedRule) => contextKeyOf(rule) === (embedCtx ?? '')
      const anchor = selectedEmbedKey
        ? (matched.find((rule) => rule.embedKey === selectedEmbedKey && inCtx(rule))
            ?? matched.find((rule) => rule.embedKey === selectedEmbedKey))
        : (matched.find(inCtx) ?? matched[0])
      doc = selectedEmbedKey
        ? docByKey.get(selectedEmbedKey)
        : (anchor ? docByKey.get(anchor.embedKey) : [...docByKey.values()][0])
      region = anchor && doc && anchor.embedKey === doc.source.key
        ? doc.regions[anchor.regionIndex]
        : doc?.regions[0]
    }
    if (!doc || !region) { setStatus('No Style surface here to write to — add a stylesheet or style block first.'); return }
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
      let ok = false
      const typed = typedPathRef.current
      const typedNested = !!(typed && typed.selector === fullSelector && typed.ctx === (embedCtx ?? ''))
      // In-scope ordinary create (simple selector at a project breakpoint, including
      // base) goes through the compiled style model so the first override is not a
      // long-lived hand-authored twin the engine ignores (#794).
      for (const selector of selectors) {
        const createRoute = routeCreateWrite({
          selector,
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
            oneOk = createNestedRule(region, typed.path, prop, value, important)
          } else if (bpMedia) {
            oneOk = createRuleInMedia(region, bpMedia, selector, prop, value, important)
          } else if (!embedCtx) {
            oneOk = createRuleAtRoot(region, selector, prop, value, important)
          } else {
            const block = listAtRuleBlocks(region).find((b) => b.atContext.join(' › ') === embedCtx && inWriteScope(b.node))
            oneOk = block
              ? createRuleInAtRule(block.node, selector, prop, value, important)
              : createRuleInQuery(region, embedCtx, selector, prop, value, important)
          }
          if (oneOk) ok = true
        }
        if (clear.length && region.root && currentContext.breakpoint) {
          const at = createRoute.path === 'model' ? createRoute : { selector, breakpoint: currentContext.breakpoint, state: '' as const }
          if (clearProps(region.root, at.selector, at.breakpoint, at.state, [...clear], defs())) ok = true
        }
      }
      if (!ok) { setStatus('Nothing to save.'); return }
      if (shouldCancelStaleWrite(startedSelection, selectedRef.current)) {
        restoreRegionCss(region.root, priorCss, postcss.parse)
        setStatus('Cancelled — selection changed.')
        return
      }
      const commitSheet = sheetProject ? reader.getState().commitElementSheet : null
      const preLive = preLiveSheetRef.current
      preLiveSheetRef.current = null
      const before = preLive && preLive.key === doc.source.key && targets.length > 1 ? preLive.code : doc.code
      const res = await writeStyleDoc(reader, doc, false, !commitSheet)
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
      const adds = targets.filter((t) => t.minted).map(({ nodeId, className }) => ({ nodeId, className }))
      if (commitSheet && sheetProject && (adds.length || res.code !== before)) {
        commitSheet({
          adds,
          extendUndo: extendWithStyleWrite(doc, elementSheetPath(sheetProject), before, res.code),
        })
      }
      setStatus(`Added ${fullSelector}.`)
      } finally {
        setBusyBoth(false)
      }
    })()
  }
  const createSelectedRule = (matched: readonly ParsedRule[], props: string | string[], value: string, important: boolean, selectorOverride?: string) => {
    const propList = Array.isArray(props) ? props : [props]
    createSelectedRuleEntries(propList.map((prop) => ({ prop, value, important })), matched, selectorOverride)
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
  const writeEmbedProp = ({ rule, matched }: WriteAt, props: string | string[], value: string, important: boolean) => {
    if (rule) {
      const ruleBp = ruleBreakpoint(rule)
      if (currentContext.breakpoint && ruleBp && ruleBp !== currentContext.breakpoint) {
        createSelectedRule(matched, props, value, important)
        return
      }
      onSetProp(rule, props, value, important)
    } else {
      createSelectedRule(matched, props, value, important)
    }
  }
  // First edit with no chip selected: pick a default CSS selector — the element's
  // first class, else its tag — so the Style surface write has a target (#797).
  const autoSelectForEdit = (): { embedSelector: string } | null => {
    if (!editSelector) {
      const minted = mintForEdit()
      return minted ? { embedSelector: minted } : null
    }
    selectActiveSelector(editSelector)
    return { embedSelector: editSelector }
  }
  const fansOut = () => reader.getState().selectedIds.length > 1 && elementClassTarget(activeSelector) != null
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
    committed((at) => {
      if (!activeSelector) {
        const route = autoSelectForEdit()
        if (route) { createSelectedRule(at.matched, props, value, important, route.embedSelector); return }
        setStatus('Nothing to style here — select an element with a class or tag.')
        return
      }
      if (fansOut()) { createSelectedRule(at.matched, props, value, important); return }
      writeEmbedProp(at, props, value, important)
    })
  }
  const clearProp = (prop: string | string[]) => {
    const props = Array.isArray(prop) ? prop : [prop]
    props.forEach((p) => liveOriginRef.current.delete(p)) // clearing is a commit too
    committed(({ rule }) => {
      if (fansOut()) createSelectedRuleEntries([], [], undefined, props)
      else if (rule) onClearProp(rule, props)
    })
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
    committed(({ rule, matched }) => {
      if (!activeSelector) {
        const route = autoSelectForEdit()
        if (route) { createSelectedRuleEntries(writes, matched, route.embedSelector); return }
        setStatus('Nothing to style here — select an element with a class or tag.')
        return
      }
      if (fansOut()) { createSelectedRuleEntries(writes, matched, undefined, clear); return }
      if (rule) {
        const ruleBp = ruleBreakpoint(rule)
        if (currentContext.breakpoint && ruleBp && ruleBp !== currentContext.breakpoint) {
          createSelectedRuleEntries(writes, matched)
          return
        }
        onPatchProps(rule, writes, clear)
        return
      }
      createSelectedRuleEntries(writes, matched)
    })
  }
  // Abandon the live writes for `prop` and put back what they overwrote — the dropdown
  // hover-scrub's counterpart to liveSetProp (closing the list without picking).
  const revertProp = (prop: string | string[]) => {
    if (!selectedRule) return
    const props = Array.isArray(prop) ? prop : [prop]
    const fanned = fansOut()
    props.forEach((p) => onRevertProp(selectedRule, p, !fanned))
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
      const fanned = fansOut()
      const sheet = docByKey.get(selectedRule.embedKey)
      if (fanned && sheet && !preLiveSheetRef.current) preLiveSheetRef.current = { key: sheet.source.key, code: sheet.code }
      const result = onLiveSetProp(selectedRule, props, value, important, clear, !fanned)
      if (result === 'suppress-grouped') setStatus(liveSuppressMessage('grouped-selector'))
    }
  }

  return { selectedRule, setProp, clearProp, patchProps, liveSetProp, writeEmptyContext }
}
