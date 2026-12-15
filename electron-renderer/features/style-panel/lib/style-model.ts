// Compiled style-authoring engine (#212).
//
// Ordinary property edits stop patching the hand-authored postcss AST in place.
// Instead they write into a JSON style model — selector → breakpoint → state →
// property → value, mirroring NativeStyle.propsByContext (types.ts) — held as a
// deterministic block of real CSS inside the same `<style>` region the panel
// already reads/writes, between two marker comments:
//
//   /* atomcrafter:model */
//   .hero { color: red }
//   /* /atomcrafter:model */
//
// The block is regenerated wholesale from the model on every edit (compileStyleModel
// is a pure function: same model in, same CSS text out, every time) and spliced back
// as real postcss nodes — built directly via postcss's node constructors, never by
// stringifying a value and re-parsing it, so a value can't break out of its
// declaration and inject a sibling rule the way concatenating-then-reparsing would
// allow. `Declaration.value` stays exactly what the old AST-patch path already
// treated it as: an opaque string the stringifier prints verbatim. Splicing real
// nodes also means every other part of the pipeline (collectRules, the cascade
// resolver, undo/redo, the existing write/coalesce path) sees ordinary CSS and
// needs no changes.
//
// The first time an edit touches a property that already has a hand-written
// declaration for that selector, "claiming" moves only that property into the
// model — every other property on the rule, and the selector's exact text, is left
// untouched. Because the claim (AST removal) and the model update both happen
// before the single subsequent `writeStyleDoc` call, the file changes once and the
// existing undo/coalescing path already records it as one step.
//
// Scope: only rules that are DIRECT children of the region root, or of one
// root-level `@media` block matching a project breakpoint, with a "simple"
// selector (a lone tag/class/attr compound, optionally with exactly one state
// pseudo) — exactly what the panel itself scaffolds for an "ordinary" edit.
// Hand-authored nested CSS, custom queries, grouped/complex selectors, and
// selectors chaining more than one state pseudo (`:active:hover`, unrepresentable
// as a single StateKey) keep using the old AST-patch path. A nested selector
// typed on Add a selector is stored here as its nest path and compiled as CSS nesting.

import postcss, { type AtRule, type ChildNode, type Comment, type Declaration, type Rule, type Root } from 'postcss'
import { directDecls, type NestStep } from './css'
import { nestPathsEqual } from './nest-identity'
import { canonicalCompound } from './selectors'
import { selectorKey, stateForSelector, STATES, type StateKey } from './resolved'
import { baseBreakpoint, breakpointForAtContext, mediaParamsForBreakpoint, nativeContextKey, normalizeMedia, type BreakpointDef } from './native-styles'
import type { BreakpointId, ParsedRule } from './types'
import { findBreakpointId } from '../../../../shared/breakpoints'
import { isElementClass } from '../../../../shared/elementClass'
import { CASCADE_LAYER_ORDER, SHARED_LAYER } from '../../../../shared/cascadeLayers'

export type StyleValue = { value: string; important: boolean }

/** selector → `${breakpoint}|${state}` → prop → value. Mirrors NativeStyle.propsByContext.
 *  Flat selectors use the map key. A nested selector is not that key. Its identity
 *  is the `NestStep[]` on `nests`, and compile emits CSS nesting for that path. */
export type NestRule = {
  path: NestStep[]
  byContext: Map<string, Map<string, StyleValue>>
}

export type StyleModel = Map<string, Map<string, Map<string, StyleValue>>> & {
  nests: NestRule[]
}

const MODEL_MARKER_START = 'atomcrafter:model'
const MODEL_MARKER_END = '/atomcrafter:model'
/** The single trailing state pseudo compileStyleModel ever appends to a selector
 *  — the same set resolved.ts's STATES carries, minus base (''). */
const STATE_SUFFIXES: StateKey[] = STATES.filter((s): s is Exclude<StateKey, ''> => s !== '')

// ─────────────────────────── Model: read / write in memory ───────────────────────────

export function emptyStyleModel(): StyleModel {
  const model = new Map() as StyleModel
  model.nests = []
  return model
}

function nestBucket(model: StyleModel, path: NestStep[]): NestRule {
  const found = model.nests.find((nest) => nestPathsEqual(nest.path, path))
  if (found) return found
  const created: NestRule = { path, byContext: new Map() }
  model.nests.push(created)
  return created
}

export function getNestValue(
  model: StyleModel,
  path: NestStep[],
  breakpoint: BreakpointId,
  prop: string,
): StyleValue | undefined {
  const bucket = model.nests.find((nest) => nestPathsEqual(nest.path, path))
  return bucket?.byContext.get(nativeContextKey(breakpoint, ''))?.get(prop.trim().toLowerCase())
}

export function setNestValue(
  model: StyleModel,
  path: NestStep[],
  breakpoint: BreakpointId,
  prop: string,
  value: StyleValue,
): void {
  const ctxKey = nativeContextKey(breakpoint, '')
  const bucket = nestBucket(model, path)
  let props = bucket.byContext.get(ctxKey)
  if (!props) { props = new Map(); bucket.byContext.set(ctxKey, props) }
  props.set(prop.trim().toLowerCase(), value)
}

function clearNestValue(model: StyleModel, path: NestStep[], breakpoint: BreakpointId, prop: string): boolean {
  const bucket = model.nests.find((nest) => nestPathsEqual(nest.path, path))
  if (!bucket) return false
  const ctxKey = nativeContextKey(breakpoint, '')
  const props = bucket.byContext.get(ctxKey)
  const key = prop.trim().toLowerCase()
  if (!props?.has(key)) return false
  props.delete(key)
  if (!props.size) bucket.byContext.delete(ctxKey)
  if (!bucket.byContext.size) model.nests = model.nests.filter((nest) => nest !== bucket)
  return true
}

export function getModelValue(
  model: StyleModel,
  selector: string,
  breakpoint: BreakpointId,
  state: StateKey,
  prop: string,
): StyleValue | undefined {
  return model.get(selector)?.get(nativeContextKey(breakpoint, state))?.get(prop.trim().toLowerCase())
}

export function setModelValue(
  model: StyleModel,
  selector: string,
  breakpoint: BreakpointId,
  state: StateKey,
  prop: string,
  value: StyleValue,
): void {
  const ctxKey = nativeContextKey(breakpoint, state)
  let byContext = model.get(selector)
  if (!byContext) { byContext = new Map(); model.set(selector, byContext) }
  let props = byContext.get(ctxKey)
  if (!props) { props = new Map(); byContext.set(ctxKey, props) }
  props.set(prop.trim().toLowerCase(), value)
}

/** Remove one property, pruning any context/selector map left empty. Returns
 *  whether anything was there to remove. */
export function clearModelValue(
  model: StyleModel,
  selector: string,
  breakpoint: BreakpointId,
  state: StateKey,
  prop: string,
): boolean {
  const ctxKey = nativeContextKey(breakpoint, state)
  const byContext = model.get(selector)
  const props = byContext?.get(ctxKey)
  const key = prop.trim().toLowerCase()
  if (!props?.has(key)) return false
  props.delete(key)
  if (!props.size) byContext!.delete(ctxKey)
  if (byContext && !byContext.size) model.delete(selector)
  return true
}

/** Drop every context keyed to `breakpoint` — plain destructive delete of that
 *  tier's model values, with no merge/reassign into a neighbor (#214). */
export function clearBreakpointFromModel(model: StyleModel, breakpoint: BreakpointId): void {
  const prefix = `${breakpoint}|`
  for (const [selector, byContext] of model) {
    for (const ctxKey of [...byContext.keys()]) {
      if (ctxKey.startsWith(prefix)) byContext.delete(ctxKey)
    }
    if (!byContext.size) model.delete(selector)
  }
  for (const nest of model.nests) {
    for (const ctxKey of [...nest.byContext.keys()]) {
      if (ctxKey.startsWith(prefix)) nest.byContext.delete(ctxKey)
    }
  }
  model.nests = model.nests.filter((nest) => nest.byContext.size > 0)
}

/** How many selector×state maps carry at least one property for `breakpoint`
 *  — the "N rules" half of the delete-confirmation copy. */
export function countModelRulesForBreakpoint(model: StyleModel, breakpoint: BreakpointId): number {
  const prefix = `${breakpoint}|`
  let n = 0
  for (const byContext of model.values()) {
    for (const [ctxKey, props] of byContext) {
      if (ctxKey.startsWith(prefix) && props.size) n += 1
    }
  }
  for (const nest of model.nests) {
    for (const [ctxKey, props] of nest.byContext) {
      if (ctxKey.startsWith(prefix) && props.size) n += 1
    }
  }
  return n
}

// ─────────────────────────── Compiling (pure) ───────────────────────────

/** Breakpoints in cascade order: base first, then the list's own (widest → narrowest) order. */
function orderedBreakpoints(defs: readonly BreakpointDef[]) {
  const base = baseBreakpoint(defs)
  return [base, ...defs.filter((bp) => bp.id !== base.id)]
}

/** Never-matching media params that still encode a paused breakpoint's id so
 *  readModelFromRoot can restore its values on unpause (#214). Unknown media
 *  features evaluate false in browsers, so the block never applies. */
function pausedMediaParams(id: BreakpointId): string {
  return `(atomcrafter-paused: ${id})`
}

function breakpointIdFromPausedMedia(params: string, defs: readonly BreakpointDef[]): BreakpointId | null {
  const m = /^\(atomcrafter-paused:\s*([^)]+)\)$/i.exec(params.trim())
  return m ? findBreakpointId(defs, m[1].trim()) : null
}

/**
 * Build the model as real, detached postcss nodes — never as interpolated text —
 * so a property value can never be re-tokenized as CSS syntax. `Declaration.value`
 * is an opaque field the stringifier prints as-is, the same guarantee the old
 * AST-patch path (`setDeclarationValue`) already relied on.
 *
 * Paused tiers (#214) still serialize their values (so unpausing is lossless)
 * under a never-matching `(atomcrafter-paused: <id>)` query instead of their real
 * `@media`, so the browser never sees them.
 */
function keepBraceSpace(node: Rule | AtRule): void {
  node.raws.between = ' '
}

function emitNest(container: Root | AtRule, path: NestStep[], props: Map<string, StyleValue>): void {
  let cursor: Root | Rule | AtRule = container
  for (const step of path) {
    if (step.kind === 'selector') {
      const rule = postcss.rule({ selector: step.selector })
      keepBraceSpace(rule)
      cursor.append(rule)
      cursor = rule
    } else {
      const at = postcss.atRule({ name: step.name, params: step.params })
      keepBraceSpace(at)
      cursor.append(at)
      cursor = at
    }
  }
  for (const [prop, { value, important }] of props) cursor.append({ prop, value, important })
  if (cursor !== container) cursor.raws.semicolon = true
}

function ruleWithProps(selector: string, props: Map<string, StyleValue>): Rule {
  const rule = postcss.rule({ selector })
  keepBraceSpace(rule)
  for (const [prop, { value, important }] of props) rule.append({ prop, value, important })
  rule.raws.semicolon = true
  return rule
}

function emitFlat(container: Root | AtRule, model: StyleModel, bp: ReturnType<typeof orderedBreakpoints>[number], element: boolean): boolean {
  let bucket: Root | AtRule | null = bp.base ? container : null
  if (!bp.base) {
    const media = bp.paused ? pausedMediaParams(bp.id) : bp.media
    if (!media) return false
    const at = postcss.atRule({ name: 'media', params: media })
    keepBraceSpace(at)
    bucket = at
  }
  if (!bucket) return false
  let any = false
  for (const [selector, byContext] of model) {
    if (isElementClassSelector(selector) !== element) continue
    for (const state of STATES) {
      const props = byContext.get(nativeContextKey(bp.id, state))
      if (!props?.size) continue
      bucket.append(ruleWithProps(`${selector}${state}`, props))
      any = true
    }
  }
  if (!element) {
    for (const nest of model.nests) {
      const props = nest.byContext.get(nativeContextKey(bp.id, ''))
      if (!props?.size) continue
      emitNest(bucket, nest.path, props)
      any = true
    }
  }
  if (!bp.base && any) container.append(bucket)
  return any
}

function buildModelRoot(model: StyleModel, defs: readonly BreakpointDef[]): Root {
  const root = postcss.root()
  const shared = postcss.atRule({ name: 'layer', params: SHARED_LAYER })
  keepBraceSpace(shared)
  let sharedAny = false
  for (const bp of orderedBreakpoints(defs)) {
    emitFlat(root, model, bp, true)
    if (emitFlat(shared, model, bp, false)) sharedAny = true
  }
  if (sharedAny) root.append(shared)
  return root
}

/**
 * The JSON style model compiled into deterministic CSS text — same model in, same
 * text out, every time. No knowledge of any existing AST; pure function of the map.
 */
export function compileStyleModel(model: StyleModel, defs: readonly BreakpointDef[]): string {
  return buildModelRoot(model, defs).toString()
}

// ─────────────────────────── Splicing the compiled block into a Root ───────────────────────────

function isMarker(node: ChildNode, text: string): node is Comment {
  return node.type === 'comment' && node.text === text
}

/** The region's own authored content — everything before the model marker (or
 *  everything, if the marker isn't there yet). What claiming is allowed to touch. */
function handAuthoredChildren(root: Root): ChildNode[] {
  const out: ChildNode[] = []
  root.each((node) => {
    if (isMarker(node, MODEL_MARKER_START)) return false
    out.push(node)
  })
  return out
}

/** Remove any previously-compiled model block (between the markers), whether or
 *  not it currently holds anything. */
function removeModelNodes(root: Root): void {
  const toRemove: ChildNode[] = []
  let inModel = false
  root.each((node) => {
    if (isMarker(node, MODEL_MARKER_START)) { inModel = true; toRemove.push(node); return }
    if (isMarker(node, MODEL_MARKER_END)) { inModel = false; toRemove.push(node); return }
    if (inModel) toRemove.push(node)
  })
  toRemove.forEach((node) => node.remove())
}

function splitStateSuffix(selector: string): { selector: string; state: StateKey } {
  for (const suffix of STATE_SUFFIXES) {
    if (selector.endsWith(suffix)) return { selector: selector.slice(0, -suffix.length), state: suffix }
  }
  return { selector, state: '' }
}

function isElementClassSelector(selector: string): boolean {
  const { selector: base } = splitStateSuffix(selector.trim())
  if (!base.startsWith('.')) return false
  return isElementClass(base.slice(1))
}

function layerParamsKey(params: string): string {
  return params.replace(/\s+/g, '').toLowerCase()
}

function ensureCascadeLayerOrder(root: Root): void {
  const want = layerParamsKey(CASCADE_LAYER_ORDER)
  let found = false
  root.each((node) => {
    if (node.type !== 'atrule' || node.name.toLowerCase() !== 'layer' || node.nodes) return
    if (layerParamsKey(node.params) === want) found = true
  })
  if (!found) root.prepend(postcss.atRule({ name: 'layer', params: CASCADE_LAYER_ORDER }))
}

/** Read the model currently compiled into `root` (empty if the marker isn't
 *  there yet — a file the engine has never written into). */
const NEST_QUERY = new Set(['media', 'container', 'supports'])

function readDecl(decl: Declaration): StyleValue {
  return { value: decl.value.trim(), important: decl.important === true }
}

export function readModelFromRoot(root: Root, defs: readonly BreakpointDef[]): StyleModel {
  const model = emptyStyleModel()
  let inModel = false
  const ingestNode = (node: ChildNode, breakpoint: BreakpointId, path: NestStep[]): void => {
    if (node.type === 'rule') {
      // eslint-disable-next-line local/no-unvalidated-assertion
      const rule = node as Rule
      const next: NestStep[] = [...path, { kind: 'selector', selector: rule.selector.trim() }]
      const decls = directDecls(rule)
      if (decls.length && next.length >= 2) {
        for (const decl of decls) setNestValue(model, next, breakpoint, decl.prop, readDecl(decl))
      } else if (decls.length) {
        const { selector, state } = splitStateSuffix(rule.selector.trim())
        for (const decl of decls) setModelValue(model, selector, breakpoint, state, decl.prop, readDecl(decl))
      }
      rule.each((child) => ingestNode(child, breakpoint, next))
      return
    }
    if (node.type !== 'atrule') return
    // eslint-disable-next-line local/no-unvalidated-assertion
    const at = node as AtRule
    const name = at.name.toLowerCase()
    // A root @media is the breakpoint wrapper, handled by the caller.
    if (path.length === 0 && name === 'media') return
    if (!NEST_QUERY.has(name)) return
    const next: NestStep[] = [...path, { kind: 'atrule', name, params: at.params.trim() }]
    const decls = directDecls(at)
    if (decls.length && next.length >= 2) {
      for (const decl of decls) setNestValue(model, next, breakpoint, decl.prop, readDecl(decl))
    }
    at.each((child) => ingestNode(child, breakpoint, next))
  }
  const ingestModelChild = (node: ChildNode): void => {
    if (node.type === 'atrule' && node.name.toLowerCase() === 'layer') {
      if (node.nodes) node.each((child) => ingestModelChild(child))
      return
    }
    if (node.type === 'atrule' && node.name.toLowerCase() === 'media') {
      const params = node.params
      const pausedId = breakpointIdFromPausedMedia(params, defs)
      const bp = pausedId ?? breakpointForAtContext(`@media ${params}`, defs)
      if (!bp) return
      node.each((child) => ingestNode(child, bp, []))
      return
    }
    ingestNode(node, baseBreakpoint(defs).id, [])
  }
  root.each((node) => {
    if (isMarker(node, MODEL_MARKER_START)) { inModel = true; return }
    if (isMarker(node, MODEL_MARKER_END)) { inModel = false; return false }
    if (!inModel) return
    ingestModelChild(node)
  })
  return model
}

/** Regenerate the model block from `model` and splice it into `root`, replacing
 *  whatever compiled block was there. Leaves no marker behind when the model is
 *  empty, so a file the engine has never populated stays untouched. */
export function applyModelToRoot(root: Root, model: StyleModel, defs: readonly BreakpointDef[]): void {
  removeModelNodes(root)
  const built = buildModelRoot(model, defs)
  if (!built.nodes.length) return
  root.append(postcss.comment({ text: MODEL_MARKER_START }))
  built.each((node) => { root.append(node) })
  root.append(postcss.comment({ text: MODEL_MARKER_END }))
}


/** Read the model out of `root` and write it back — used after a base flip or
 *  pause toggle changes the list's media params, so cascade direction /
 *  paused encoding updates without touching hand-authored CSS (#214). */
export function recompileModelInRoot(root: Root, defs: readonly BreakpointDef[]): void {
  applyModelToRoot(root, readModelFromRoot(root, defs), defs)
}

/** Plain destructive delete of one breakpoint's model values in `root`, then
 *  recompile. Hand-authored CSS outside the markers is never touched. */
export function stripBreakpointFromRoot(root: Root, breakpoint: BreakpointId, defs: readonly BreakpointDef[]): void {
  const model = readModelFromRoot(root, defs)
  clearBreakpointFromModel(model, breakpoint)
  applyModelToRoot(root, model, defs)
}


/** True when `node` currently sits inside the compiled model block (vs. the
 *  hand-authored zone) — the read side of the claim boundary. */
export function isModelOwned(root: Root, node: ChildNode): boolean {
  let top: ChildNode = node
  // eslint-disable-next-line local/no-unvalidated-assertion
  while (top.parent && top.parent.type !== 'root') top = top.parent as ChildNode
  let inModel = false
  let owned = false
  root.each((child) => {
    if (isMarker(child, MODEL_MARKER_START)) { inModel = true; return }
    if (isMarker(child, MODEL_MARKER_END)) { inModel = false; return }
    if (child === top) { owned = inModel; return false }
  })
  return owned
}

// ─────────────────────────── Claiming ───────────────────────────

function removeIfEmpty(rule: Rule): void {
  let hasContent = false
  rule.each((node) => { if (node.type === 'decl' || node.type === 'rule' || node.type === 'atrule') hasContent = true })
  if (!hasContent) rule.remove()
}


/**
 * Find `selectorText`'s hand-authored rule at `breakpoint` (a direct child of the
 * root, or of a root-level `@media` matching that breakpoint) and remove only its
 * declaration for `prop` — every other declaration, and the rule's own selector
 * text, is untouched. Removes the rule once it holds nothing. Returns the claimed
 * value, or null when there was no such hand-authored declaration to claim.
 *
 * When more than one hand-authored rule shares the selector, the LAST one is
 * claimed — the one the cascade actually resolves to (matching the panel's own
 * last-match-wins convention, e.g. EmbedEditor's `lastDeclFor`) — so claiming the
 * value the panel is showing never leaves a stale earlier duplicate behind.
 */
export function claimDeclaration(
  root: Root,
  selectorText: string,
  breakpoint: BreakpointId,
  prop: string,
  defs: readonly BreakpointDef[],
): StyleValue | null {
  const key = selectorKey(selectorText)
  const hand = handAuthoredChildren(root)
  let target: Rule | null = null
  if (breakpoint === baseBreakpoint(defs).id) {
    for (const node of hand) {
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (node.type === 'rule' && selectorKey((node as Rule).selector) === key) target = node as Rule
    }
  } else {
    const media = mediaParamsForBreakpoint(breakpoint, defs)
    if (!media) return null
    for (const node of hand) {
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (node.type !== 'atrule' || (node as AtRule).name.toLowerCase() !== 'media') continue
      // eslint-disable-next-line local/no-unvalidated-assertion
      if (normalizeMedia((node as AtRule).params) !== normalizeMedia(media)) continue
      // eslint-disable-next-line local/no-unvalidated-assertion
      ;(node as AtRule).each((child) => {
        // eslint-disable-next-line local/no-unvalidated-assertion
        if (child.type === 'rule' && selectorKey((child as Rule).selector) === key) target = child as Rule
      })
    }
  }
  if (!target) return null
  const propKey = prop.trim().toLowerCase()
  let decl: Declaration | null = null
  directDecls(target).forEach((d) => { if (d.prop.trim().toLowerCase() === propKey) decl = d })
  if (!decl) return null
  // eslint-disable-next-line local/no-unvalidated-assertion
  const claimed: StyleValue = { value: (decl as Declaration).value.trim(), important: (decl as Declaration).important === true }
  // eslint-disable-next-line local/no-unvalidated-assertion
  ;(decl as Declaration).remove()
  removeIfEmpty(target)
  return claimed
}

// ─────────────────────────── The write path ───────────────────────────

export type ModelEdit = {
  root: Root
  selector: string
  breakpoint: BreakpointId
  state: StateKey
  /** Set when the edit targets a nested selector. The path is the identity. */
  nest: NestStep[] | null
}

/** Nest path of a rule that lives inside another rule. A root-level breakpoint
 *  `@media` is not part of the path. */
function isRootLayer(node: AtRule): boolean {
  return node.name.toLowerCase() === 'layer' && node.parent?.type === 'root'
}

function isBreakpointMedia(at: AtRule): boolean {
  if (at.name.toLowerCase() !== 'media') return false
  const parent = at.parent
  if (!parent) return false
  if (parent.type === 'root') return true
  return parent.type === 'atrule' && isRootLayer(parent)
}

function ruleOrAtParent(node: Rule | AtRule): Rule | AtRule | 'stop' | 'invalid' {
  const parent = node.parent
  if (!parent || parent.type === 'root') return 'stop'
  if (parent.type === 'rule' || parent.type === 'atrule') return parent
  return 'invalid'
}

export function nestPathFromNode(node: Rule): NestStep[] | null {
  const steps: NestStep[] = []
  let current: Rule | AtRule = node
  for (;;) {
    if (current.type === 'rule') {
      steps.unshift({ kind: 'selector', selector: current.selector.trim() })
    } else if (current.name.toLowerCase() !== 'layer') {
      if (isBreakpointMedia(current)) break
      if (!NEST_QUERY.has(current.name.toLowerCase())) return null
      const name = current.name.toLowerCase()
      steps.unshift({ kind: 'atrule', name, params: current.params.trim() })
    }
    const parent = ruleOrAtParent(current)
    if (parent === 'invalid') return null
    if (parent === 'stop') break
    current = parent
  }
  return steps.length >= 2 ? steps : null
}

function breakpointWrapping(node: Rule, defs: readonly BreakpointDef[]): BreakpointId | null {
  let current: Rule | AtRule = node
  for (;;) {
    const parent = ruleOrAtParent(current)
    if (parent === 'stop' || parent === 'invalid') break
    if (parent.type === 'atrule' && isBreakpointMedia(parent)) {
      return breakpointIdFromPausedMedia(parent.params, defs) ?? breakpointForAtContext(`@media ${parent.params}`, defs)
    }
    current = parent
  }
  return baseBreakpoint(defs).id
}

/** Which breakpoint/state/selector an "ordinary" edit on `rule` targets, and the
 *  Root to write into — or null when the rule is outside the engine's scope
 *  (hand-authored nested CSS, a custom query, a grouped/complex selector, or a
 *  selector chaining more than one state pseudo), so the caller should fall back
 *  to the old AST-patch path. A nest stored in the model block stays on its path. */
export function modelEditContext(rule: ParsedRule, defs: readonly BreakpointDef[]): ModelEdit | null {
  const node = rule.node
  const parent = node.parent
  if (!parent) return null
  const nest = nestPathFromNode(node)
  if (nest && isModelOwned(node.root(), node)) {
    const breakpoint = breakpointWrapping(node, defs)
    if (!breakpoint) return null
    return { root: node.root(), selector: rule.selectorText, breakpoint, state: '', nest }
  }
  let breakpoint: BreakpointId
  if (parent.type === 'root') {
    breakpoint = baseBreakpoint(defs).id
  } else if (parent.type === 'atrule' && isRootLayer(parent) && isModelOwned(node.root(), node)) {
    breakpoint = baseBreakpoint(defs).id
  } else if (parent.type === 'atrule' && isBreakpointMedia(parent)) {
    if (parent.parent?.type === 'atrule' && !isModelOwned(node.root(), node)) return null
    const bp = breakpointForAtContext(`@media ${parent.params}`, defs)
    if (!bp) return null
    breakpoint = bp
  } else {
    return null
  }
  const canon = canonicalCompound(rule.selectorText)
  // `simple` allows any number of chained state pseudos (`:active:hover`), but the
  // model only ever carries ONE StateKey per selector — bail rather than mis-slice.
  if (!canon.simple || canon.pseudoClasses.length > 1) return null
  const state = stateForSelector(rule.selectorText)
  const selector = state ? rule.selectorText.slice(0, -state.length) : rule.selectorText
  return { root: node.root(), selector, breakpoint, state, nest: null }
}

/** Set one property through the model — claiming its hand-authored declaration
 *  first if this is the first time the engine has touched it. */
export function writeModelValue(
  root: Root,
  selector: string,
  breakpoint: BreakpointId,
  state: StateKey,
  prop: string,
  value: StyleValue,
  defs: readonly BreakpointDef[],
): void {
  ensureCascadeLayerOrder(root)
  const model = readModelFromRoot(root, defs)
  const propKey = prop.trim().toLowerCase()
  if (getModelValue(model, selector, breakpoint, state, propKey) === undefined) {
    claimDeclaration(root, `${selector}${state}`, breakpoint, propKey, defs)
  }
  setModelValue(model, selector, breakpoint, state, propKey, value)
  applyModelToRoot(root, model, defs)
}

/** Write one property on a nest path and compile that path as CSS nesting. */
export function writeNestModelValue(
  root: Root,
  path: NestStep[],
  breakpoint: BreakpointId,
  prop: string,
  value: StyleValue,
  defs: readonly BreakpointDef[],
): void {
  ensureCascadeLayerOrder(root)
  const model = readModelFromRoot(root, defs)
  setNestValue(model, path, breakpoint, prop, value)
  applyModelToRoot(root, model, defs)
}

export function readOwnedValue(ctx: ModelEdit, prop: string, defs: readonly BreakpointDef[]): StyleValue | undefined {
  const model = readModelFromRoot(ctx.root, defs)
  if (ctx.nest) return getNestValue(model, ctx.nest, ctx.breakpoint, prop)
  return getModelValue(model, ctx.selector, ctx.breakpoint, ctx.state, prop)
}

/** Later edits of a nested selector go through the same path. Flat edits stay flat. */
export function writeModelEdit(ctx: ModelEdit, prop: string, value: StyleValue, defs: readonly BreakpointDef[]): void {
  if (ctx.nest) {
    writeNestModelValue(ctx.root, ctx.nest, ctx.breakpoint, prop, value, defs)
    return
  }
  writeModelValue(ctx.root, ctx.selector, ctx.breakpoint, ctx.state, prop, value, defs)
}

export function clearNestProps(
  root: Root,
  path: NestStep[],
  breakpoint: BreakpointId,
  props: string[],
  defs: readonly BreakpointDef[],
): boolean {
  const model = readModelFromRoot(root, defs)
  let changed = false
  for (const prop of props) {
    if (clearNestValue(model, path, breakpoint, prop)) changed = true
  }
  if (changed) applyModelToRoot(root, model, defs)
  return changed
}

export function clearModelEdit(ctx: ModelEdit, props: string[], defs: readonly BreakpointDef[]): boolean {
  if (ctx.nest) return clearNestProps(ctx.root, ctx.nest, ctx.breakpoint, props, defs)
  return clearProps(ctx.root, ctx.selector, ctx.breakpoint, ctx.state, props, defs)
}

/**
 * Clear one or more properties wherever each currently lives — the model, the
 * hand-authored zone, or (defensively) neither — reading and recompiling the
 * model once for the whole batch. Returns whether anything moved.
 */
export function clearProps(
  root: Root,
  selector: string,
  breakpoint: BreakpointId,
  state: StateKey,
  props: string[],
  defs: readonly BreakpointDef[],
): boolean {
  const model = readModelFromRoot(root, defs)
  let changed = false
  const stillHandAuthored: string[] = []
  for (const prop of props) {
    if (clearModelValue(model, selector, breakpoint, state, prop)) changed = true
    else stillHandAuthored.push(prop)
  }
  if (changed) applyModelToRoot(root, model, defs)
  // Only properties the model didn't have could still be sitting in the
  // hand-authored zone (claiming keeps the two disjoint) — no need to re-scan
  // the ones just cleared from the model.
  for (const prop of stillHandAuthored) {
    if (claimDeclaration(root, `${selector}${state}`, breakpoint, prop, defs) != null) changed = true
  }
  return changed
}

export function clearProp(
  root: Root,
  selector: string,
  breakpoint: BreakpointId,
  state: StateKey,
  prop: string,
  defs: readonly BreakpointDef[],
): boolean {
  return clearProps(root, selector, breakpoint, state, [prop], defs)
}

/** Remove exactly one property from the model, given it's already known to live
 *  there (see isModelOwned) — the counterpart to `removeDeclaration` for the old
 *  AST path. */
export function clearModelValueFromRoot(
  root: Root,
  selector: string,
  breakpoint: BreakpointId,
  state: StateKey,
  prop: string,
  defs: readonly BreakpointDef[],
): void {
  const model = readModelFromRoot(root, defs)
  clearModelValue(model, selector, breakpoint, state, prop)
  applyModelToRoot(root, model, defs)
}
