// consumer: style-panel rule edits — writes to an EXISTING embed rule: set, clear,
// live-set and revert a property, replace or remove the rule, and the raw-CSS toggle.
// Grouped selectors are split first so an edit only touches the picked one.
import { useCallback, useRef } from 'react'
import { selectorsMatch } from './lib/resolved'
import type { Declaration } from 'postcss'
import { boxSideValue, clearBoxSides, setBoxSide } from './lib/box-shorthand'
import { addDeclaration, appendDecl, directDecls, removeRule, removeRuleIfEmpty, replaceRuleCss, splitRuleSelectorAt } from './lib/css'
import { clearProps as clearModelProps, getModelValue, modelEditContext, readModelFromRoot, writeModelValue } from './lib/style-model'
import { routeCommitWrite, routeLiveWrite } from './lib/style-write'
import { hostBreakpointDefs } from './lib/host-breakpoint-defs'
import { canonicalCompound, parseSelectorList } from './lib/selectors'
import { navigateToStyleSource, writeStyleDoc } from './lib/embed-sources'
import type { ParsedDeclaration, ParsedRule } from './lib/types'
import type { HostReader } from './lib/host-reader'
import type { SaveState } from './useSaveState'
import type { EditTarget } from './useEditTarget'
import type { StyleScanState } from './useEmbedScan'

// Whether the style model (not the hand-authored CSS) holds `prop` for this edit.
const modelOwns = (ctx: ReturnType<typeof modelEditContext>, prop: string, defs: ReturnType<typeof hostBreakpointDefs>): boolean =>
  ctx != null && getModelValue(readModelFromRoot(ctx.root, defs), ctx.selector, ctx.breakpoint, ctx.state, prop) !== undefined

export function useRuleEdits({ reader, save, scan, target }: {
  reader: HostReader
  save: SaveState
  scan: StyleScanState
  target: EditTarget
}) {
  const { setStatus, setBusyBoth, setSaveError, markPending, clearPending } = save
  const { docByKey, refreshDerived, inComponentRef, setRawRuleId, pageInstancesRef } = scan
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
  const applyEdit = useCallback(async (rule: ParsedRule, mutate: () => boolean | void) => {
    const doc = docByKey.get(rule.embedKey)
    if (!doc) { setStatus('Lost track of the source embed — try Rescan.'); return }
    setBusyBoth(true)
    setStatus('Saving…')
    // try/finally so `busy` ALWAYS clears — a throw here (e.g. materializing a complex
    // nested selector) must not leave the panel stuck busy, which disables every button.
    try {
      const result = mutate()
      if (result === false) { setStatus('Nothing to save.'); return }
      // Persist FIRST, then rebuild the panel's own model. The write is what the canvas
      // sees, and refreshDerived re-resolves every rule against the element — running it
      // first put a full model rebuild (and, for a <style> node, the page save behind it)
      // between the click and the canvas, so the edit showed up seconds late.
      const res = await writeStyleDoc(reader, doc)
      await refreshDerived()
      if (!res.ok) {
        // A page-level embed can't be written while a component is open. Keep the
        // in-memory edit and remember it — it flushes automatically on exit.
        if (inComponentRef.current && !doc.source.fromComponent) {
          markPending(doc.source.key)
          setStatus('Held — this rule lives in the page, so the canvas shows it once you leave the component.')
          return
        }
        setSaveError(res.error)
        return
      }
      clearPending(doc.source.key)
      setStatus(rule.fromComponent
        ? `Saved. This style block is shared by every instance of ${rule.componentName ?? 'the component'}.`
        : 'Saved to Style surface.')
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
  const onSetProp = useCallback((rule: ParsedRule, prop: string, value: string, important: boolean) => {
    void applyEdit(rule, () => {
      const { rule: editRule } = splitForEdit(rule)
      const defs = hostBreakpointDefs(reader.getState())
      const ctx = modelEditContext(editRule, defs)
      // A side a hand-authored box shorthand decides (`padding: a b`) is edited
      // inside the shorthand — the model only knows longhands.
      if (!modelOwns(ctx, prop, defs) && setBoxSide(editRule.node, prop, value, important)) return
      // Ordinary in-scope commit goes through the style-write façade → model (#794).
      if (routeCommitWrite({ modelEligible: ctx != null }).path === 'model' && ctx) {
        writeModelValue(ctx.root, ctx.selector, ctx.breakpoint, ctx.state, prop, { value, important }, defs)
        return
      }
      const target = lastDeclFor(editRule, prop)
      if (target) { target.value = value; target.important = important; return }
      return addDeclaration(editRule, prop, value, important)
    })
  }, [applyEdit, splitForEdit])
  const onClearProp = useCallback((rule: ParsedRule, prop: string | string[]) => {
    const props = Array.isArray(prop) ? prop : [prop]
    void applyEdit(rule, () => {
      const { rule: editRule } = splitForEdit(rule)
      const defs = hostBreakpointDefs(reader.getState())
      const ctx = modelEditContext(editRule, defs)
      // Sides a box shorthand decides: the shorthand splits into the sides left over.
      const viaShorthand = clearBoxSides(editRule.node, props.filter((p) => !modelOwns(ctx, p, defs)))
      if (ctx) {
        if (!clearModelProps(ctx.root, ctx.selector, ctx.breakpoint, ctx.state, props, defs) && !viaShorthand.length) return false
        return
      }
      const targets: Declaration[] = []
      directDecls(editRule.node).forEach((decl) => { if (props.includes(decl.prop)) targets.push(decl) })
      if (!targets.length && !viaShorthand.length) return false
      targets.forEach((decl) => decl.remove())
      removeRuleIfEmpty(editRule)
    })
  }, [applyEdit, splitForEdit])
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
  const onLiveSetProp = useCallback((rule: ParsedRule, prop: string, value: string, important: boolean): 'applied' | 'suppress-grouped' => {
    const defs = hostBreakpointDefs(reader.getState())
    const ctx = modelEditContext(rule, defs)
    const liveRoute = routeLiveWrite({
      modelEligible: ctx != null,
      breakpointMismatch: false, // caller gates mismatch before invoking
      groupedSplittable: isGroupedSplittable(rule),
    })
    if (liveRoute.path === 'suppress') return 'suppress-grouped'
    const doc = docByKey.get(rule.embedKey)
    if (!doc) return 'applied'

    if (liveRoute.path === 'model' && ctx) {
      // Box-shorthand sides still owned by hand-authored shorthand stay on the AST
      // until claimed — same gate as commit.
      if (!modelOwns(ctx, prop, defs)) {
        const fromShorthand = boxSideValue(rule.node, prop)
        if (setBoxSide(rule.node, prop, value, important)) {
          if (!liveOriginRef.current.has(prop)) liveOriginRef.current.set(prop, fromShorthand)
          void writeStyleDoc(reader, doc, true).then((res) => {
            if (!res.ok && inComponentRef.current && !doc.source.fromComponent) markPending(doc.source.key)
          })
          return 'applied'
        }
      }
      const prior = getModelValue(readModelFromRoot(ctx.root, defs), ctx.selector, ctx.breakpoint, ctx.state, prop)
      if (!liveOriginRef.current.has(prop)) {
        liveOriginRef.current.set(prop, prior ? { value: prior.value, important: prior.important } : null)
      }
      liveModelPropsRef.current.add(prop)
      writeModelValue(ctx.root, ctx.selector, ctx.breakpoint, ctx.state, prop, { value, important }, defs)
      void writeStyleDoc(reader, doc, true).then((res) => {
        if (!res.ok && inComponentRef.current && !doc.source.fromComponent) markPending(doc.source.key)
      })
      return 'applied'
    }

    const matches = declsFor(rule, prop)
    const target = matches.length ? matches[matches.length - 1] : null
    const fromShorthand = boxSideValue(rule.node, prop)
    if (!liveOriginRef.current.has(prop)) {
      liveOriginRef.current.set(prop, fromShorthand ?? (target ? { value: target.value, important: !!target.important } : null))
    }
    if (setBoxSide(rule.node, prop, value, important)) { /* written inside the shorthand */ }
    else if (target) { target.value = value; target.important = important }
    else appendDecl(rule.node, prop, value, important)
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
    const viaModel = liveModelPropsRef.current.has(prop)
    liveModelPropsRef.current.delete(prop)
    const doc = docByKey.get(rule.embedKey)
    if (!doc) return
    if (viaModel) {
      const defs = hostBreakpointDefs(reader.getState())
      const ctx = modelEditContext(rule, defs)
      if (ctx) {
        if (origin) writeModelValue(ctx.root, ctx.selector, ctx.breakpoint, ctx.state, prop, origin, defs)
        else clearModelProps(ctx.root, ctx.selector, ctx.breakpoint, ctx.state, [prop], defs)
        void writeStyleDoc(reader, doc, true).then((res) => {
          if (!res.ok && inComponentRef.current && !doc.source.fromComponent) markPending(doc.source.key)
        })
        return
      }
    }
    const matches = declsFor(rule, prop)
    const target = matches.length ? matches[matches.length - 1] : null
    if (origin) {
      if (setBoxSide(rule.node, prop, origin.value, origin.important)) { /* restored inside the shorthand */ }
      else if (target) { target.value = origin.value; target.important = origin.important }
      else appendDecl(rule.node, prop, origin.value, origin.important)
    } else if (target) {
      target.remove()
    }
    void writeStyleDoc(reader, doc, true).then((res) => {
      if (!res.ok && inComponentRef.current && !doc.source.fromComponent) markPending(doc.source.key)
    })
  }, [docByKey, markPending, reader])
  const onRemoveRule = useCallback((rule: ParsedRule) => {
    void applyEdit(rule, () => removeRule(splitForEdit(rule).rule))
  }, [applyEdit, splitForEdit])
  const onSaveRaw = useCallback((rule: ParsedRule, css: string) => {
    void applyEdit(rule, () => {
      const result = replaceRuleCss(rule, css)
      if (!result.ok) { setSaveError(`Invalid CSS: ${result.error}`); return false }
      setRawRuleId(null)
      return true
    })
  }, [applyEdit])
  // Select the source embed on the Webflow canvas (from a provenance embed chip).
  // Component embeds carry no page instance, so pass the current page's instances
  // for navigateToStyleSource to find one to enter.
  const openEmbedByKey = useCallback((embedKey: string) => {
    const doc = docByKey.get(embedKey)
    if (!doc) { setStatus('Lost track of the source embed — try Rescan.'); return }
    void navigateToStyleSource(reader, doc.source, pageInstancesRef.current).then((res) => {
      if (!res.ok) setStatus(`Couldn't open it on the canvas: ${res.error}`)
    })
  }, [docByKey])
  const toggleRaw = useCallback((ruleId: string) => {
    setRawRuleId((cur) => (cur === ruleId ? null : ruleId))
  }, [])

  return { onSetProp, onClearProp, onLiveSetProp, onRevertProp, liveOriginRef, onRemoveRule, onSaveRaw, openEmbedByKey, toggleRaw }
}

export type RuleEdits = ReturnType<typeof useRuleEdits>
