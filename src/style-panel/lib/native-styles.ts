// Native Webflow class styles — the responsive/breakpoint model + the pure
// helpers that project a NativeModel (read in webflow.ts) into the resolved
// style panel. Class styles are read/written through the Designer Style API
// (getProperties/setProperty), keyed by (breakpoint, pseudo). Tag styles have no
// Designer API, so they never appear here — those edits fall back to an embed.
//
// Breakpoint media/cascade math takes an explicit list (`BreakpointDef[]`) —
// there is no process-global live binding. The host (StylePanel → useStyleStore)
// supplies the project list; pure helpers never read ambient state.

import { STATES, type NativeContribution, type StateKey, type StyleContext } from './resolved'
import type { BreakpointId, NativeModel } from './types'
import { findBreakpointId, type Breakpoint } from '../../../shared/breakpoints.ts'

// ─────────────────────────── Breakpoints + states ───────────────────────────

export type NativeStyleOptions = { breakpoint?: BreakpointId; pseudo?: string }

export type BreakpointDef = {
  id: BreakpointId
  label: string
  /** Canonical `@media` condition, used to merge an equivalent embed query. */
  media: string | null
  /** True for the one entry cascade tiers are measured from (= the panel's
   *  Base). Desktop breakpoints inherit up from it, mobile ones down — its
   *  position in the list, not its id, is what the cascade math cares about. */
  base?: boolean
  /** Icon catalog id (#186/#211) — see src/icons/breakpointIconCatalog.ts. */
  icon?: string
  /** Compile-time toggle (#214): skip this tier's `@media` on regenerate. */
  paused?: boolean
}

type BreakpointInput = Breakpoint

/**
 * Media query for one entry given the full ordered list (widest → narrowest).
 * Base is unqualified; entries narrower than base keep `(max-width: Npx)`;
 * entries wider than base flip to `(min-width: (next-narrower.maxWidth + 1)px)`
 * so cascade direction tracks whichever entry is flagged base (#198/#214).
 */
function mediaForBreakpoint(list: ReadonlyArray<BreakpointInput>, index: number): string | null {
  const bp = list[index]
  if (bp.base) return null
  const baseIndex = list.findIndex((entry) => entry.base)
  if (baseIndex < 0) {
    return bp.maxWidth == null ? null : `(max-width: ${bp.maxWidth}px)`
  }
  if (index > baseIndex) {
    // Narrower than base — max-width band.
    return bp.maxWidth == null ? null : `(max-width: ${bp.maxWidth}px)`
  }
  // Wider than base — min-width starts where the next-narrower band ends.
  const narrower = list[index + 1]
  if (narrower?.maxWidth == null) return null
  return `(min-width: ${narrower.maxWidth + 1}px)`
}

/** Project breakpoint list → cascade/media defs the style panel and model use. */
export function breakpointDefsFrom(list: ReadonlyArray<BreakpointInput>): BreakpointDef[] {
  return list.map((bp, index) => {
    const def: BreakpointDef = {
      id: bp.id,
      label: bp.label,
      media: mediaForBreakpoint(list, index),
      base: bp.base,
      icon: bp.icon,
    }
    if (bp.paused) def.paused = true
    return def
  })
}

/**
 * True when any shared breakpoint id would compile to a different `@media`
 * string after the list edit (maxWidth, reorder, neighbor-dependent min-width).
 * Ids only in `after` (adds) or only in `before` (deletes) do not count — those
 * paths do not need a media recompile of existing model CSS (#793).
 */
export function mediaAttributionChanged(
  before: ReadonlyArray<BreakpointInput>,
  after: ReadonlyArray<BreakpointInput>,
): boolean {
  const prev = new Map(breakpointDefsFrom(before).map((d) => [d.id, d.media]))
  const next = new Map(breakpointDefsFrom(after).map((d) => [d.id, d.media]))
  for (const [id, media] of prev) {
    if (!next.has(id)) continue
    if (next.get(id) !== media) return true
  }
  return false
}

/** The entry flagged `base` in an ordered breakpoint list — the cascade's root
 *  tier (0). Any list shape works as long as exactly one entry carries it. */
export function baseBreakpoint(defs: readonly BreakpointDef[]): BreakpointDef {
  const found = defs.find((bp) => bp.base)
  if (!found) throw new Error('breakpoint list has no entry flagged base')
  return found
}

// No breakpoint is listed for its own sake, even Base's narrower siblings —
// a project's list can define widths nobody has written a rule for yet, and
// those sit above the queries the project actually uses. Every breakpoint
// appears on the same terms — listed when it carries styles — so a project
// that does use one still sees it, and one that doesn't isn't asked to
// scroll past it.

// The panel's interaction state → Webflow pseudo (null = base / noPseudo).
const PSEUDO_FOR_STATE: Record<StateKey, string | null> = {
  '': null,
  ':hover': 'hover',
  ':focus': 'focus',
  ':active': 'active',
}

export const breakpointLabel = (id: BreakpointId, defs: readonly BreakpointDef[]): string =>
  defs.find((bp) => bp.id === id)?.label ?? id

/** The `@media` condition for a breakpoint (e.g. `(max-width: 767px)`), or null for main/base. */
export const mediaParamsForBreakpoint = (id: BreakpointId, defs: readonly BreakpointDef[]): string | null =>
  defs.find((bp) => bp.id === id)?.media ?? null

// Same compilation Webflow applies to a class display name → CSS class name.
// Duplicated (not imported from webflow.ts) to keep this module free of the
// Designer bridge and avoid an import cycle.
function compileClass(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\-_\s]/g, '')
    .replace(/\s+/g, '-')
}

export function normalizeMedia(text: string): string {
  return text.replace(/^@media/i, '').replace(/\s+/g, '').toLowerCase()
}

// ─────────────────────────── Context helpers ───────────────────────────

/** Key into NativeStyle.propsByContext for a (breakpoint, state) pair. */
export function nativeContextKey(breakpoint: BreakpointId, state: StateKey): string {
  return `${breakpoint}|${state}`
}

/** The panel StyleContext for one project breakpoint — Base for the flagged
 *  base entry, `bp:<id>` otherwise, with the matching embed `@media` if the
 *  element has one. */
export function styleContextForBreakpoint(
  bp: BreakpointDef,
  defs: readonly BreakpointDef[],
  embedContextKeys: readonly string[] = [],
): StyleContext {
  if (bp.base) {
    return { key: '', label: 'Base', breakpoint: bp.id, embedAtContext: '' }
  }
  const embedAtContext = embedContextKeys.find((key) => breakpointForAtContext(key, defs) === bp.id) ?? null
  return { key: `bp:${bp.id}`, label: bp.label, breakpoint: bp.id, embedAtContext }
}

/** Panel context key for a canvas breakpoint id — Base is `''`, others `bp:<id>`. */
export function panelContextKeyForBreakpoint(breakpointId: BreakpointId, defs: readonly BreakpointDef[]): string {
  return breakpointId === baseBreakpoint(defs).id ? '' : `bp:${breakpointId}`
}

/** The Webflow breakpoint an embed at-context is equivalent to, if any. */
export function breakpointForAtContext(atContext: string, defs: readonly BreakpointDef[]): BreakpointId | null {
  const norm = normalizeMedia(atContext)
  for (const bp of defs) {
    if (bp.media && normalizeMedia(bp.media) === norm) return bp.id
  }
  return null
}

/**
 * Style options for a native read at a raw breakpoint + state. Returns `undefined`
 * for the base/main breakpoint with no pseudo, so the caller invokes
 * `getProperties()` with no argument — Webflow's documented way to read base. An
 * empty-object argument (`{}`) is truthy and can hit the API's "a breakpoint was
 * specified" path, which reads the Designer's *current* breakpoint instead of
 * base — hiding desktop/base styles whenever the Designer isn't on desktop.
 */
export function readOptionsFor(
  breakpoint: BreakpointId,
  state: StateKey,
  defs: readonly BreakpointDef[],
): NativeStyleOptions | undefined {
  const options: NativeStyleOptions = {}
  if (breakpoint !== baseBreakpoint(defs).id) options.breakpoint = breakpoint
  const pseudo = PSEUDO_FOR_STATE[state]
  if (pseudo) options.pseudo = pseudo
  return Object.keys(options).length ? options : undefined
}

/**
 * Style options for a native write at the current panel context + state. Returns
 * `undefined` for base/main with no pseudo so the write targets base via the
 * no-argument form (see readOptionsFor — an empty `{}` can be treated as the
 * editing breakpoint instead of base).
 */
export function optionsFor(
  context: StyleContext,
  state: StateKey,
  defs: readonly BreakpointDef[],
): NativeStyleOptions | undefined {
  const options: NativeStyleOptions = {}
  if (context.breakpoint && context.breakpoint !== baseBreakpoint(defs).id) options.breakpoint = context.breakpoint
  const pseudo = PSEUDO_FOR_STATE[state]
  if (pseudo) options.pseudo = pseudo
  return Object.keys(options).length ? options : undefined
}

// ─────────────────────────── Projection into the panel ───────────────────────────

/** Breakpoints where any applied style has native values (across read states). */
export function nativeBreakpointsWithValues(
  model: NativeModel | null,
  defs: readonly BreakpointDef[],
): Set<BreakpointId> {
  const out = new Set<BreakpointId>()
  if (!model) return out
  for (const style of model.styles) {
    for (const [key, props] of style.propsByContext) {
      const id = props.size ? findBreakpointId(defs, key.split('|')[0]) : null
      if (id) out.add(id)
    }
  }
  return out
}

/** True when a breakpoint has any native value (drives the dropdown dot). */
export function nativeHasValues(
  model: NativeModel | null,
  breakpoint: BreakpointId,
  defs: readonly BreakpointDef[],
): boolean {
  return nativeBreakpointsWithValues(model, defs).has(breakpoint)
}

/**
 * Build the panel's ordered context list: Base + embed `@media`/`@container`
 * contexts (tagging any that equal a Webflow breakpoint) + native-only Webflow
 * breakpoints that carry values (plus the editing breakpoint so you
 * can always add there). Ordering: Base, then the Webflow scale, then other
 * embed queries.
 */
export function buildStyleContexts(
  defs: readonly BreakpointDef[],
  embedContextKeys: string[],
  model: NativeModel | null,
  editingBreakpoint: BreakpointId | null,
  /** Embed at-contexts where the selected element actually has styles. Custom
   *  queries and up-breakpoints only appear in the list when they're in here. */
  styledEmbedContexts: ReadonlySet<string> = new Set(),
  /** At-contexts belonging to the file being written into — the open component's
   *  own queries. They lead the custom-query group; ones reaching this element
   *  from somewhere else in the project follow. */
  ownContexts: ReadonlySet<string> = new Set(),
): StyleContext[] {
  const list: StyleContext[] = []
  const usedBp = new Set<BreakpointId>()
  const base = baseBreakpoint(defs)

  const nativeBps = nativeBreakpointsWithValues(model, defs)
  if (editingBreakpoint && editingBreakpoint !== base.id) nativeBps.add(editingBreakpoint)

  embedContextKeys.forEach((key) => {
    if (key === '') {
      list.push({ key: '', label: 'Base', breakpoint: base.id, embedAtContext: '' })
      usedBp.add(base.id)
      return
    }
    const bp = breakpointForAtContext(key, defs)
    if (bp) {
      // A breakpoint query, listed when it carries values — native, or the
      // element has styles here. Key it by `bp:<id>` (NOT the embed @media
      // string) so the selected breakpoint stays stable across elements —
      // different elements may or may not have an equivalent embed @media, but
      // Tablet is always Tablet.
      if (usedBp.has(bp)) return
      if (!nativeBps.has(bp) && !styledEmbedContexts.has(key)) return
      usedBp.add(bp)
      list.push({ key: `bp:${bp}`, label: breakpointLabel(bp, defs), breakpoint: bp, embedAtContext: key })
    } else {
      // A custom @media/@container: show only when the element has styles there,
      // so it doesn't clutter the list for every page-wide query in an embed.
      if (!styledEmbedContexts.has(key)) return
      list.push({ key, label: key, breakpoint: null, embedAtContext: key })
    }
  })

  // Any breakpoint the loop above did not reach, on the same terms: it is
  // listed because something is written there, not because it exists.
  for (const def of defs) {
    if (def.id === base.id || usedBp.has(def.id)) continue
    if (!nativeBps.has(def.id)) continue
    usedBp.add(def.id)
    list.push({ key: `bp:${def.id}`, label: def.label, breakpoint: def.id, embedAtContext: null })
  }

  return list
    .map((context, index) => ({ context, index }))
    .sort((a, b) => rank(a.context, ownContexts, defs) - rank(b.context, ownContexts, defs) || a.index - b.index)
    .map((entry) => entry.context)
}

function rank(
  context: StyleContext,
  ownContexts: ReadonlySet<string>,
  defs: readonly BreakpointDef[],
): number {
  if (context.key === '') return -1
  if (context.breakpoint) return defs.findIndex((bp) => bp.id === context.breakpoint)
  // Non-breakpoint embed contexts (@container, custom @media) come last — and
  // among those, the open component's own queries come first. They're the ones
  // being worked on; a query reaching this element from a project-wide stylesheet
  // is further away in every sense.
  return ownContexts.has(context.embedAtContext ?? '') ? 100 : 101
}

/**
 * The breakpoints whose native values apply at `target`, weakest (base) first →
 * `target` last. Webflow's max-width breakpoints (Tablet/Mobile) inherit down
 * from base; the min-width desktop ones inherit up from base. Reading only the
 * exact bucket would hide inherited base styles when viewing a breakpoint.
 * Purely positional — works for any ordered list with one entry flagged `base`.
 */
export function breakpointCascade(target: BreakpointId, defs: readonly BreakpointDef[]): BreakpointId[] {
  const base = baseBreakpoint(defs)
  const t = defs.findIndex((bp) => bp.id === target)
  const m = defs.findIndex((bp) => bp.id === base.id)
  if (t < 0 || t === m) return [base.id]
  const chain: BreakpointId[] = [base.id]
  const step = t > m ? 1 : -1
  for (let i = m + step; i !== t + step; i += step) chain.push(defs[i].id)
  return chain
}

/** The cascade tier of a breakpoint (0 = base/main; higher = narrower). A value
 *  read at this tier is "set here"; a lower tier is inherited from a wider one. */
export function breakpointTier(target: BreakpointId, defs: readonly BreakpointDef[]): number {
  return breakpointCascade(target, defs).length - 1
}

/**
 * Native contributions for a context + state. Folds the whole breakpoint cascade
 * (base → the editing breakpoint) so inherited base styles show alongside the
 * breakpoint's own overrides; `bpTier` marks each value's cascade position so a
 * narrower breakpoint wins a same-specificity tie. Empty for a non-breakpoint
 * context.
 */
export function nativeContribsFor(
  model: NativeModel | null,
  context: StyleContext,
  state: StateKey,
  defs: readonly BreakpointDef[],
): NativeContribution[] {
  if (!model) return []
  // An embed-only query context (@media/@container that isn't a Webflow breakpoint) has
  // no breakpoint of its own, but the element's native class styles still apply inside it
  // — fall back to the base (main) native cascade so they fold in (as inherited/orange),
  // rather than vanishing when you view a query.
  const chain = breakpointCascade(context.breakpoint || baseBreakpoint(defs).id, defs)
  // In an interaction-state view (:hover/…), base-state values still apply and are
  // overridden by the state's own — fold both (base first). The state's values get a
  // pseudo-class specificity bump so they win, and `atState` marks them "set here"
  // (a base value shown in a hover view is inherited → orange).
  const stateChain: StateKey[] = state ? ['', state] : ['']
  const out: NativeContribution[] = []
  for (const style of model.styles) {
    // A combo at index i is produced by i+1 classes; a standalone (attribute-only)
    // base class by exactly one — its true class-specificity.
    const baseDepth = style.applied ? style.index + 1 : 1
    // The style's real selector is its whole combo chain (`.test.is-2`), not just
    // the leaf class — so an override names the full selector that beats a value.
    const baseSelector = `.${style.namePath.map(compileClass).join('.')}`
    chain.forEach((bp, bpTier) => {
      for (const st of stateChain) {
        const props = style.propsByContext.get(nativeContextKey(bp, st))
        if (!props) continue
        const atState = st === state
        const classDepth = baseDepth + (st ? 1 : 0) // the :state pseudo adds specificity
        const selector = `${baseSelector}${st}`
        props.forEach((native, prop) => {
          out.push({ styleIndex: style.index, className: style.className, selector, prop, value: native.value, isVariable: native.isVariable, classDepth, bpTier, atState })
        })
      }
    })
  }
  return out
}

/** A native Webflow class-style selector for the picker (combo chain + any state). */
export type NativeSelectorChip = { text: string; classDepth: number; state: StateKey; inContext: boolean }

/**
 * Native class-style selectors — each style's full combo chain (`.test.is-2`) plus
 * any interaction state it sets (`.test:hover`). A selector is listed when it has
 * its OWN values in ANY breakpoint (not inherited base values); `inContext` marks
 * whether it does so at the requested `breakpoint`, so the picker can DIM (rather
 * than hide) selectors styled only in other breakpoints — matching how embed
 * selectors from every query are listed.
 */
export function nativeSelectorChips(
  model: NativeModel | null,
  breakpoint: BreakpointId,
  defs: readonly BreakpointDef[],
): NativeSelectorChip[] {
  if (!model) return []
  const out: NativeSelectorChip[] = []
  for (const style of model.styles) {
    const classDepth = style.applied ? style.index + 1 : 1
    const base = `.${style.namePath.map(compileClass).join('.')}`
    for (const state of STATES) {
      const hasAnywhere = defs.some((bp) => {
        const p = style.propsByContext.get(nativeContextKey(bp.id, state))
        return !!(p && p.size)
      })
      if (!hasAnywhere) continue
      const here = style.propsByContext.get(nativeContextKey(breakpoint, state))
      out.push({ text: `${base}${state}`, classDepth, state, inContext: !!(here && here.size) })
    }
  }
  return out
}

/** The picked tokens as a plain compiled class chain, or null (tag/attr present). */
function pickedClassNames(selectedTokens: string[]): string[] | null {
  const names: string[] = []
  for (const token of selectedTokens) {
    if (!token.startsWith('class:')) return null
    names.push(compileClass(token.slice('class:'.length)))
  }
  return names.length ? names : null
}

/**
 * The native style whose class chain matches the picked class tokens, or null —
 * returns the position in `model.styles` (the index used for reads/writes).
 * A combo style at applied index i represents classes[0..i], so native editing is
 * offered when the pick equals that whole prefix set. A single picked class also
 * matches a standalone (attribute-only) project style of the same name — the case
 * where the element carries the class via its `class` attribute, not the Styles
 * panel, yet a Webflow class of that name exists and is editable.
 */
export function selectedNativeIndexFor(model: NativeModel | null, selectedTokens: string[]): number | null {
  if (!model) return null
  const picked = pickedClassNames(selectedTokens)
  if (!picked) return null
  const pickedSet = new Set(picked)

  // Combo-chain match against the applied prefix classes[0..i].
  const applied = model.styles.filter((style) => style.applied)
  for (let i = 0; i < applied.length; i += 1) {
    if (i + 1 !== pickedSet.size) continue
    const chain = new Set(applied.slice(0, i + 1).map((style) => style.className))
    if (chain.size === pickedSet.size && [...pickedSet].every((name) => chain.has(name))) {
      return model.styles.indexOf(applied[i])
    }
  }

  // Standalone match: one class the element carries via its `class` attribute whose
  // project-level Webflow style we resolved by name.
  if (pickedSet.size === 1) {
    const [name] = [...pickedSet]
    const standalone = model.styles.find((style) => !style.applied && style.className === name)
    if (standalone) return model.styles.indexOf(standalone)
  }
  return null
}
