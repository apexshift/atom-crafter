// consumer: style-panel rule edits — writes to an EXISTING embed rule: set, clear,
// live-set and revert a property, replace or remove the rule, and raw CSS.
// Grouped selectors are split first so an edit only touches the picked one.
import { useCallback, useRef } from 'react'
import { selectorsMatch } from './lib/resolved'
import type { Declaration, Root, Rule } from 'postcss'
import { boxSideValue, clearBoxSides, setBoxSide } from './lib/box-shorthand'
import { addDeclaration, appendDecl, directDecls, removeRule, removeRuleIfEmpty, replaceRuleCss, splitRuleSelectorAt } from './lib/css'
import { clearModelEdit, modelEditContext, nestPathFromNode, readOwnedValue, writeModelEdit, type ModelEdit } from './lib/style-model'
import { styleWriteTarget } from './lib/cascadeWrite'
import { ensureElementStyleDoc, isElementStyleDoc } from './lib/elementStyleDoc'
import { nestPathsEqual } from './lib/nest-identity'
import { routeCommitWrite, routeLiveWrite } from './lib/style-write'
import { hostBreakpointDefs } from './lib/host-breakpoint-defs'
import { canonicalCompound, parseSelectorList } from './lib/selectors'
import { navigateToStyleSource, writeStyleDoc, type StyleDoc } from './lib/embed-sources'
import type { StyleCompanion } from './lib/settleBrokenClass'
import type { ParsedDeclaration, ParsedRule } from './lib/types'
import type { HostReader } from './lib/host-reader'
import type { SaveState } from './useSaveState'
import type { EditTarget } from './useEditTarget'
import type { StyleScanState } from './useEmbedScan'

// A model write rebuilds the rule, so the node the panel is holding can leave the
// tree before the next keystroke. Edit the rule that is still there, matched by
// selector, so the rest of a burst updates the file instead of a detached copy.
function ruleStillInTree(doc: StyleDoc, rule: ParsedRule): ParsedRule {
  if (rule.node.parent) return rule
  const wantNest = rule.nest
  const want = rule.selectorText.trim()
  for (const region of doc.regions) {
    let found: Rule | null = null
    region.root?.walkRules((node) => {
      if (found) return
      if (wantNest && wantNest.length >= 2) {
        const path = nestPathFromNode(node)
        if (path && nestPathsEqual(path, wantNest)) found = node
        return
      }
      if (node.selector.trim() === want) found = node
    })
    if (found) return { ...rule, node: found }
  }
  return rule
}

// Whether the style model (not the hand-authored CSS) holds `prop` for this edit.
const modelOwns = (ctx: ReturnType<typeof modelEditContext>, prop: string, defs: ReturnType<typeof hostBreakpointDefs>): boolean =>
  ctx != null && readOwnedValue(ctx, prop, defs) !== undefined

function elementClassOffSheet(selector: string, doc: StyleDoc | undefined): boolean {
  return styleWriteTarget(selector) === 'element' && !isElementStyleDoc(doc)
}

export function useRuleEdits({ reader, save, scan, target, onEnsureElementImport }: {
  reader: HostReader
  save: SaveState
  scan: Pick<StyleScanState, 'docByKey' | 'refreshDerived' | 'inComponentRef' | 'pageInstancesRef'>
  target: EditTarget
  onEnsureElementImport?: () => void
}) {
  const { setStatus, setBusyBoth, setSaveError, markPending, clearPending } = save
  const { docByKey, refreshDerived, inComponentRef, pageInstancesRef } = scan
  const { activeSelectorRef } = target
  // True when the active selector is ONE splittable member of a grouped rule
  // (`.a::before, .b::after { … }`) — i.e. an edit should be scoped to just that
  // selector rather than the whole comma-separated group. Complex grouped
  // selectors (shown as a single full-group chip) don't match any lone member and
  // so return false — they edit the whole rule.
  const isGroupedSplittable = useCallback((rule: ParsedRule): boolean => {
    const selectors = rule.node.selectors
    const active = activeSelectorRef.current
    if (!selectors || selectors.length <= 1 || !active) return false
    return selectors.some((s) => selectorsMatch(s, active) && canonicalCompound(s).splittable)
  }, [])
  // Isolate the active selector out of a grouped rule before editing so the change
  // only affects the selected chip, leaving the group's other selectors untouched.
  // Returns the rule to edit (the isolated clone, or the original when there's
  // nothing to split) plus a remapper from an original decl to its clone
  // counterpart (declarations are cloned in the same order) for decl-addressed edits.
  const splitForEdit = useCallback((rule: ParsedRule): {
    rule: ParsedRule
    remap: (decl: ParsedDeclaration) => ParsedDeclaration
  } => {
    const identity = { rule, remap: (d: ParsedDeclaration) => d }
    const selectors = rule.node.selectors
    const active = activeSelectorRef.current
    if (!selectors || selectors.length <= 1 || !active) return identity
    const index = selectors.findIndex((s) => selectorsMatch(s, active) && canonicalCompound(s).splittable)
    if (index < 0) return identity
    const origNodes: Declaration[] = []
    rule.node.walkDecls((d) => { origNodes.push(d) })
    const clone = splitRuleSelectorAt(rule.node, index)
    if (!clone) return identity
    const cloneNodes: Declaration[] = []
    clone.walkDecls((d) => { cloneNodes.push(d) })
    const editRule: ParsedRule = {
      ...rule,
      node: clone,
      selectorText: clone.selector,
      selectors: parseSelectorList(clone.selector),
      declarations: rule.declarations.map((d, i) => ({ ...d, node: cloneNodes[i] ?? d.node })),
    }
    const remap = (decl: ParsedDeclaration): ParsedDeclaration => {
      const i = origNodes.indexOf(decl.node)
      return i >= 0 ? editRule.declarations[i] : decl
    }
    return { rule: editRule, remap }
  }, [])
  // Run a synchronous AST mutation, refresh the model, then persist the embed.
  type RawWrite = {
    ok: boolean
    path: string | null
    before: string
    after: string
    companion: StyleCompanion | null
  }
  const applyEdit = useCallback(async (rule: ParsedRule, mutate: (live: ParsedRule) => boolean | void, recordHistory = true): Promise<RawWrite> => {
    const doc = docByKey.get(rule.embedKey)
    const failed = (path: string | null = null): RawWrite => ({ ok: false, path, before: '', after: '', companion: null })
    if (!doc) { setStatus('Lost track of the source embed — try Rescan.'); return failed() }
    setBusyBoth(true)
    setStatus('Saving…')
    // try/finally so `busy` ALWAYS clears — a throw here (e.g. materializing a complex
    // nested selector) must not leave the panel stuck busy, which disables every button.
    try {
      const result = mutate(ruleStillInTree(doc, rule))
      if (result === false) { setStatus('Nothing to save.'); return failed() }
      // Persist FIRST, then rebuild the panel's own model. The write is what the canvas
      // sees, and refreshDerived re-resolves every rule against the element — running it
      // first put a full model rebuild (and, for a <style> node, the page save behind it)
      // between the click and the canvas, so the edit showed up seconds late.
      const before = doc.code
      const res = await writeStyleDoc(reader, doc, false, recordHistory)
      await refreshDerived()
      if (!res.ok) {
        // A page-level embed can't be written while a component is open. Keep the
        // in-memory edit and remember it — it flushes automatically on exit.
        if (inComponentRef.current && !doc.source.fromComponent) {
          markPending(doc.source.key)
          setStatus('Held — this rule lives in the page, so the canvas shows it once you leave the component.')
          return failed()
        }
        setSaveError(res.error)
        return failed()
      }
      clearPending(doc.source.key)
      setStatus(rule.fromComponent
        ? `Saved. This style block is shared by every instance of ${rule.componentName ?? 'the component'}.`
        : 'Saved to Style surface.')
      const origin = doc.source.origin
      const path = origin.kind === 'file' || origin.kind === 'astro' ? origin.path : null
      return { ok: true, path, before, after: res.code, companion: res.companion }
    } finally {
      setBusyBoth(false)
    }
  }, [clearPending, docByKey, markPending, refreshDerived])
  // Property-addressed writes for always-rendered controls. We look up nodes in
  // the live postcss AST (not rule.declarations) so these stay correct after a
  // live edit appended a node the model hasn't rebuilt yet — otherwise a blur
  // commit would double-add. Update-or-add on set; remove every match on clear.
  const lastDeclFor = (rule: ParsedRule, prop: string): Declaration | null => {
    const key = prop.toLowerCase()
    const matches = directDecls(rule.node).filter((d) => d.prop.trim().toLowerCase() === key)
    return matches.length ? matches[matches.length - 1] : null
  }
  const writeOneProp = (
    editRule: ParsedRule,
    prop: string,
    value: string,
    important: boolean,
    defs: ReturnType<typeof hostBreakpointDefs>,
    ctx: ReturnType<typeof modelEditContext>,
  ): boolean => {
    // A side a hand-authored box shorthand decides (`padding: a b`) is edited
    // inside the shorthand — the model only knows longhands.
    if (!modelOwns(ctx, prop, defs) && setBoxSide(editRule.node, prop, value, important)) return true
    // Ordinary in-scope commit goes through the style-write façade → model (#794).
    if (routeCommitWrite({ modelEligible: ctx != null }).path === 'model' && ctx) {
      writeModelEdit(ctx, prop, { value, important }, defs)
      return true
    }
    const target = lastDeclFor(editRule, prop)
    if (target) { target.value = value; target.important = important; return true }
    return addDeclaration(editRule, prop, value, important)
  }

  const clearPropsInRule = (
    editRule: ParsedRule,
    props: string[],
    defs: ReturnType<typeof hostBreakpointDefs>,
    ctx: ReturnType<typeof modelEditContext>,
  ): boolean => {
    // Sides a box shorthand decides: the shorthand splits into the sides left over.
    const viaShorthand = clearBoxSides(editRule.node, props.filter((p) => !modelOwns(ctx, p, defs)))
    if (ctx) {
      return !!(clearModelEdit(ctx, props, defs) || viaShorthand.length)
    }
    const targets: Declaration[] = []
    directDecls(editRule.node).forEach((decl) => { if (props.includes(decl.prop)) targets.push(decl) })
    if (!targets.length && !viaShorthand.length) return false
    targets.forEach((decl) => decl.remove())
    removeRuleIfEmpty(editRule)
    return true
  }

  const ensureImportRef = useRef(onEnsureElementImport)
  ensureImportRef.current = onEnsureElementImport
  const elementLiveRef = useRef<Pick<ModelEdit, 'selector' | 'breakpoint' | 'state' | 'nest'> | null>(null)
  const liveElementPropsRef = useRef(new Set<string>())
  const saveElement = useCallback(async (ctx: ModelEdit, apply: (edit: ModelEdit) => void, live: boolean): Promise<boolean> => {
    const doc = await ensureElementStyleDoc(reader, docByKey)
    const root = doc?.regions[0]?.root
    if (!doc || !root) {
      if (!live) setStatus('Could not write the element stylesheet.')
      return false
    }
    ensureImportRef.current?.()
    apply({ ...ctx, root })
    const res = await writeStyleDoc(reader, doc, live)
    if (!live) await refreshDerived()
    if (!res.ok) {
      if (!live) setSaveError(res.error)
      else if (inComponentRef.current && !doc.source.fromComponent) markPending(doc.source.key)
      return false
    }
    if (!live) {
      clearPending(doc.source.key)
      setStatus('Saved to Style surface.')
    }
    return true
  }, [clearPending, docByKey, inComponentRef, markPending, reader, refreshDerived, setSaveError, setStatus])

  // `prop` may be a list (linked spacing sides, Shift-drag). One applyEdit so
  // concurrent saves can't race and keep only the last property.
  const onSetProp = useCallback((rule: ParsedRule, prop: string | string[], value: string, important: boolean) => {
    const props = Array.isArray(prop) ? prop : [prop]
    const defs = hostBreakpointDefs(reader.getState())
    const doc = docByKey.get(rule.embedKey)
    const ctx = doc ? modelEditContext(ruleStillInTree(doc, rule), defs) : null
    if (ctx && elementClassOffSheet(`${ctx.selector}${ctx.state}`, doc)) {
      void (async () => {
        setBusyBoth(true)
        setStatus('Saving…')
        try {
          await saveElement(ctx, (edit) => {
            for (const one of props) writeModelEdit(edit, one, { value, important }, defs)
          }, false)
        } finally {
          setBusyBoth(false)
        }
      })()
      return
    }
    void applyEdit(rule, (live) => {
      const { rule: editRule } = splitForEdit(live)
      const liveDefs = hostBreakpointDefs(reader.getState())
      const liveCtx = modelEditContext(editRule, liveDefs)
      let changed = false
      for (const one of props) {
        if (writeOneProp(editRule, one, value, important, liveDefs, liveCtx)) changed = true
      }
      return changed ? undefined : false
    })
  }, [applyEdit, docByKey, reader, saveElement, setBusyBoth, setStatus, splitForEdit])
  const onClearProp = useCallback((rule: ParsedRule, prop: string | string[]) => {
    const props = Array.isArray(prop) ? prop : [prop]
    const defs = hostBreakpointDefs(reader.getState())
    const doc = docByKey.get(rule.embedKey)
    const ctx = doc ? modelEditContext(ruleStillInTree(doc, rule), defs) : null
    if (ctx && elementClassOffSheet(`${ctx.selector}${ctx.state}`, doc)) {
      void (async () => {
        setBusyBoth(true)
        setStatus('Saving…')
        try {
          await saveElement(ctx, (edit) => { clearModelEdit(edit, props, defs) }, false)
        } finally {
          setBusyBoth(false)
        }
      })()
      return
    }
    void applyEdit(rule, (live) => {
      const { rule: editRule } = splitForEdit(live)
      const liveDefs = hostBreakpointDefs(reader.getState())
      const liveCtx = modelEditContext(editRule, liveDefs)
      return clearPropsInRule(editRule, props, liveDefs, liveCtx) ? undefined : false
    })
  }, [applyEdit, docByKey, reader, saveElement, setBusyBoth, setStatus, splitForEdit])
  // Mixed set + clear in one edit (e.g. physical ↔ logical spacing migrate).
  const onPatchProps = useCallback((
    rule: ParsedRule,
    sets: ReadonlyArray<{ prop: string; value: string; important: boolean }>,
    clear: readonly string[] = [],
  ) => {
    const defs = hostBreakpointDefs(reader.getState())
    const doc = docByKey.get(rule.embedKey)
    const ctx = doc ? modelEditContext(ruleStillInTree(doc, rule), defs) : null
    if (ctx && elementClassOffSheet(`${ctx.selector}${ctx.state}`, doc)) {
      void (async () => {
        setBusyBoth(true)
        setStatus('Saving…')
        try {
          await saveElement(ctx, (edit) => {
            if (clear.length) clearModelEdit(edit, [...clear], defs)
            for (const entry of sets) writeModelEdit(edit, entry.prop, { value: entry.value, important: entry.important }, defs)
          }, false)
        } finally {
          setBusyBoth(false)
        }
      })()
      return
    }
    void applyEdit(rule, (live) => {
      const { rule: editRule } = splitForEdit(live)
      const liveDefs = hostBreakpointDefs(reader.getState())
      const liveCtx = modelEditContext(editRule, liveDefs)
      let changed = false
      if (clear.length && clearPropsInRule(editRule, [...clear], liveDefs, liveCtx)) changed = true
      for (const entry of sets) {
        if (writeOneProp(editRule, entry.prop, entry.value, entry.important, liveDefs, liveCtx)) changed = true
      }
      return changed ? undefined : false
    })
  }, [applyEdit, docByKey, reader, saveElement, setBusyBoth, setStatus, splitForEdit])
  // What a live write overwrote, per property — captured on the FIRST live write since
  // the last commit, so onRevertProp can put it back if the edit is abandoned (scrubbing
  // out of a dropdown without picking). `null` records "the property wasn't there".
  const liveOriginRef = useRef(new Map<string, { value: string; important: boolean } | null>())
  // Props whose live preview went through the compiled model — revert must too (#795).
  const liveModelPropsRef = useRef(new Set<string>())
  const declsFor = (rule: ParsedRule, prop: string): Declaration[] => {
    const key = prop.toLowerCase()
    return directDecls(rule.node).filter((d) => d.prop.trim().toLowerCase() === key)
  }
  // Live set while typing: same ownership as blur commit for in-scope rules
  // (model when eligible — #795); otherwise AST. No busy flag; blur still runs
  // the authoritative onSetProp. Returns whether the write applied or was
  // suppressed so the panel can surface feedback.
  // `prop` may be a list (linked sides) — mutate all, then one writeStyleDoc.
  // `clear` drops conflicting longhands/shorthands in the same tick (linked
  // spacing → `padding-inline` must not leave `padding-left` winning the cascade).
  const onLiveSetProp = useCallback((rule: ParsedRule, prop: string | string[], value: string, important: boolean, clear: readonly string[] = []): 'applied' | 'suppress-grouped' => {
    const props = Array.isArray(prop) ? prop : [prop]
    const defs = hostBreakpointDefs(reader.getState())
    const doc = docByKey.get(rule.embedKey)
    if (!doc) return 'applied'
    const liveRule = ruleStillInTree(doc, rule)
    const ctx = modelEditContext(liveRule, defs)
    const liveRoute = routeLiveWrite({
      modelEligible: ctx != null,
      breakpointMismatch: false, // caller gates mismatch before invoking
      groupedSplittable: isGroupedSplittable(liveRule),
    })
    if (liveRoute.path === 'suppress') return 'suppress-grouped'

    if (liveRoute.path === 'model' && ctx && elementClassOffSheet(`${ctx.selector}${ctx.state}`, doc)) {
      elementLiveRef.current = { selector: ctx.selector, breakpoint: ctx.breakpoint, state: ctx.state, nest: ctx.nest }
      void (async () => {
        const elementDoc = await ensureElementStyleDoc(reader, docByKey)
        const root = elementDoc?.regions[0]?.root
        if (!elementDoc || !root) return
        ensureImportRef.current?.()
        const edit: ModelEdit = { ...ctx, root }
        if (clear.length) clearModelEdit(edit, [...clear], defs)
        for (const one of props) {
          const prior = readOwnedValue(edit, one, defs)
          if (!liveOriginRef.current.has(one)) {
            liveOriginRef.current.set(one, prior ? { value: prior.value, important: prior.important } : null)
          }
          liveModelPropsRef.current.add(one)
          liveElementPropsRef.current.add(one)
          writeModelEdit(edit, one, { value, important }, defs)
        }
        void writeStyleDoc(reader, elementDoc, true)
      })()
      return 'applied'
    }

    if (clear.length) clearPropsInRule(liveRule, [...clear], defs, ctx)

    for (const one of props) {
      if (liveRoute.path === 'model' && ctx) {
        // Box-shorthand sides still owned by hand-authored shorthand stay on the AST
        // until claimed — same gate as commit.
        if (!modelOwns(ctx, one, defs)) {
          const fromShorthand = boxSideValue(liveRule.node, one)
          if (setBoxSide(liveRule.node, one, value, important)) {
            if (!liveOriginRef.current.has(one)) liveOriginRef.current.set(one, fromShorthand)
            continue
          }
        }
        const prior = readOwnedValue(ctx, one, defs)
        if (!liveOriginRef.current.has(one)) {
          liveOriginRef.current.set(one, prior ? { value: prior.value, important: prior.important } : null)
        }
        liveModelPropsRef.current.add(one)
        writeModelEdit(ctx, one, { value, important }, defs)
        continue
      }

      const matches = declsFor(liveRule, one)
      const target = matches.length ? matches[matches.length - 1] : null
      const fromShorthand = boxSideValue(liveRule.node, one)
      if (!liveOriginRef.current.has(one)) {
        liveOriginRef.current.set(one, fromShorthand ?? (target ? { value: target.value, important: !!target.important } : null))
      }
      if (setBoxSide(liveRule.node, one, value, important)) { /* written inside the shorthand */ }
      else if (target) { target.value = value; target.important = important }
      else appendDecl(liveRule.node, one, value, important)
    }
    void writeStyleDoc(reader, doc, true).then((res) => {
      if (!res.ok && inComponentRef.current && !doc.source.fromComponent) markPending(doc.source.key)
    })
    return 'applied'
  }, [docByKey, markPending, isGroupedSplittable, reader])
  // Undo the live writes for `prop` — restore the value they overwrote, or remove the
  // declaration again if there wasn't one. The rule itself is left alone even if that
  // empties it: an abandoned preview must not delete anything the user had.
  const onRevertProp = useCallback((rule: ParsedRule, prop: string) => {
    if (!liveOriginRef.current.has(prop)) return
    const origin = liveOriginRef.current.get(prop) ?? null
    liveOriginRef.current.delete(prop)
    const viaElement = liveElementPropsRef.current.has(prop)
    liveElementPropsRef.current.delete(prop)
    const viaModel = liveModelPropsRef.current.has(prop)
    liveModelPropsRef.current.delete(prop)
    if (viaElement && elementLiveRef.current) {
      const saved = elementLiveRef.current
      void (async () => {
        const elementDoc = await ensureElementStyleDoc(reader, docByKey)
        const root = elementDoc?.regions[0]?.root
        if (!elementDoc || !root) return
        const defs = hostBreakpointDefs(reader.getState())
        const edit: ModelEdit = { ...saved, root }
        if (origin) writeModelEdit(edit, prop, origin, defs)
        else clearModelEdit(edit, [prop], defs)
        void writeStyleDoc(reader, elementDoc, true)
      })()
      return
    }
    const doc = docByKey.get(rule.embedKey)
    if (!doc) return
    const liveRule = ruleStillInTree(doc, rule)
    if (viaModel) {
      const defs = hostBreakpointDefs(reader.getState())
      const ctx = modelEditContext(liveRule, defs)
      if (ctx) {
        if (origin) writeModelEdit(ctx, prop, origin, defs)
        else clearModelEdit(ctx, [prop], defs)
        void writeStyleDoc(reader, doc, true).then((res) => {
          if (!res.ok && inComponentRef.current && !doc.source.fromComponent) markPending(doc.source.key)
        })
        return
      }
    }
    const matches = declsFor(liveRule, prop)
    const target = matches.length ? matches[matches.length - 1] : null
    if (origin) {
      if (setBoxSide(liveRule.node, prop, origin.value, origin.important)) { /* restored inside the shorthand */ }
      else if (target) { target.value = origin.value; target.important = origin.important }
      else appendDecl(liveRule.node, prop, origin.value, origin.important)
    } else if (target) {
      target.remove()
    }
    void writeStyleDoc(reader, doc, true).then((res) => {
      if (!res.ok && inComponentRef.current && !doc.source.fromComponent) markPending(doc.source.key)
    })
  }, [docByKey, markPending, reader])
  const onRemoveRule = useCallback((rule: ParsedRule) => {
    void applyEdit(rule, (live) => removeRule(splitForEdit(live).rule))
  }, [applyEdit, splitForEdit])
  const onSaveRaw = useCallback((rule: ParsedRule, css: string, recordHistory = true) => {
    return applyEdit(rule, (live) => {
      const result = replaceRuleCss(live, css)
      if (!result.ok) { setSaveError(`Invalid CSS: ${result.error}`); return false }
      return true
    }, recordHistory)
  }, [applyEdit])
  // Select the source embed on the host canvas (from a provenance embed chip).
  // Component embeds carry no page instance, so pass the current page's instances
  // for navigateToStyleSource to find one to enter.
  const openEmbedByKey = useCallback((embedKey: string) => {
    const doc = docByKey.get(embedKey)
    if (!doc) { setStatus('Lost track of the source embed — try Rescan.'); return }
    void navigateToStyleSource(reader, doc.source, pageInstancesRef.current).then((res) => {
      if (!res.ok) setStatus(`Couldn't open it on the canvas: ${res.error}`)
    })
  }, [docByKey])

  return { onSetProp, onClearProp, onPatchProps, onLiveSetProp, onRevertProp, liveOriginRef, onRemoveRule, onSaveRaw, openEmbedByKey }
}

export type RuleEdits = ReturnType<typeof useRuleEdits>
