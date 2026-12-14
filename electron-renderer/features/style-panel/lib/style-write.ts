// consumer: useStyleWrites / StylePanelContext — style-write façade (#794) for
// ordinary panel property edits.
//
// Sections only call `setProp` / `clearProp` / `liveSetProp` (via StylePanelContext).
// Those land in `useStyleWrites`, which routes through this module's table so
// create / commit / clear share one ownership story. Do not invent a fourth
// write path from a section.
//
// Routing table (in-scope = simple selector, ≤1 state pseudo, root or
// project-breakpoint media — not nested typed path, not a custom query):
//
// | Intent  | Panel entry                         | In-scope ordinary              | Out-of-scope / custom          |
// |---------|-------------------------------------|--------------------------------|--------------------------------|
// | create  | `setProp` when no matching rule     | `writeModelValue` (this route) | AST `createRule*` helpers      |
// | commit  | `setProp` → `onSetProp`             | `writeModelValue`              | AST patch / box-shorthand      |
// | clear   | `clearProp` → `onClearProp`         | `clearProps` (model)           | AST remove                     |
// | live    | `liveSetProp`                       | model-aware path (#795)        | AST, or suppress + status      |
//
// Computed styles are display fill-in only — they never become “set” through
// this façade. Hand-authored nested CSS, custom queries, and complex/grouped
// selectors keep the existing AST fallback.
//
// Async create / empty-context writes capture the selection at start and
// no-op if it changed before mutate/persist (`shouldCancelStaleWrite`).

import type { Root } from 'postcss'
import { canonicalCompound } from './selectors'
import { stateForSelector, type StateKey } from './resolved'
import type { BreakpointId } from './types'
import { isElementClass, type ElementClass } from '../../../../shared/elementClass.ts'

export type CreateWriteRoute =
  | { path: 'model'; selector: string; breakpoint: BreakpointId; state: StateKey }
  | { path: 'ast'; reason: 'custom-query' | 'nested' | 'complex-selector' }

export type CommitWriteRoute =
  | { path: 'model' }
  | { path: 'ast' }

export type LiveSuppressReason = 'breakpoint-mismatch' | 'grouped-selector'

export type LiveWriteRoute =
  | { path: 'model' }
  | { path: 'ast' }
  | { path: 'suppress'; reason: LiveSuppressReason }

/** Whether a selector can be authored through the compiled style model. */
export function isModelWriteEligible(selector: string): boolean {
  const canon = canonicalCompound(selector)
  return canon.simple && canon.pseudoClasses.length <= 1
}

/**
 * First create / first override at the editing context: model when in-scope,
 * otherwise the existing AST create helpers.
 */
export function routeCreateWrite(input: {
  selector: string
  /** Project breakpoint (including base). `null` = custom query context. */
  breakpoint: BreakpointId | null
  typedNested: boolean
}): CreateWriteRoute {
  if (input.typedNested) return { path: 'ast', reason: 'nested' }
  if (input.breakpoint == null) return { path: 'ast', reason: 'custom-query' }
  if (!isModelWriteEligible(input.selector)) return { path: 'ast', reason: 'complex-selector' }
  const state = stateForSelector(input.selector)
  const selector = state ? input.selector.slice(0, -state.length) : input.selector
  return { path: 'model', selector, breakpoint: input.breakpoint, state }
}

/**
 * Blur/commit on an existing rule: model when `modelEditContext` succeeded,
 * otherwise AST. Callers pass the eligibility boolean from that helper so this
 * stays a thin routing table rather than re-deriving parent/@media shape.
 */
export function routeCommitWrite(input: { modelEligible: boolean }): CommitWriteRoute {
  return input.modelEligible ? { path: 'model' } : { path: 'ast' }
}

/**
 * Live scrub (#795): same ownership as commit when it runs. Grouped-splittable
 * and breakpoint-mismatch cases suppress (blur/commit still apply) with UI
 * feedback via `liveSuppressMessage`.
 */
export function routeLiveWrite(input: {
  modelEligible: boolean
  breakpointMismatch: boolean
  groupedSplittable: boolean
}): LiveWriteRoute {
  if (input.groupedSplittable) return { path: 'suppress', reason: 'grouped-selector' }
  if (input.breakpointMismatch) return { path: 'suppress', reason: 'breakpoint-mismatch' }
  return input.modelEligible ? { path: 'model' } : { path: 'ast' }
}

/** Transient status copy when live scrub is suppressed (#795). */
export function liveSuppressMessage(reason: LiveSuppressReason): string {
  if (reason === 'breakpoint-mismatch') {
    return 'Live preview paused — this style is at another breakpoint. Commit to create an override here.'
  }
  return 'Live preview paused — grouped selector; commit applies the change.'
}

/**
 * Async create / empty-context writes must no-op when selection changed before
 * mutate or persist (#795). Compare the host selection identity captured at start.
 */
export function shouldCancelStaleWrite(startedSelection: unknown, currentSelection: unknown): boolean {
  return startedSelection !== currentSelection
}

/**
 * Snapshot a region's CSS text before an in-memory mutate so a cancelled async
 * write can restore the prior AST (#795).
 */
export function snapshotRegionCss(root: Root | null | undefined): string | null {
  return root ? root.toString() : null
}

/** Restore a postcss Root from a prior `snapshotRegionCss` string. */
export function restoreRegionCss(
  root: Root | null | undefined,
  priorCss: string | null,
  parse: (css: string) => Root,
): void {
  if (!root || priorCss == null) return
  const nodes = [...parse(priorCss).nodes]
  root.removeAll()
  for (const node of nodes) root.append(node)
}

export function elementClassTarget(selector: string): ElementClass | null {
  const canon = canonicalCompound(selector)
  const [token] = canon.tokens
  if (!canon.splittable || canon.tokens.length !== 1 || !token?.startsWith('class:')) return null
  const name = token.slice('class:'.length)
  return isElementClass(name) ? name : null
}
