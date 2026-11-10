// Style-write façade (#794) — ordinary panel property edits.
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
// | live    | `liveSetProp`                       | model-aware path (#795)        | AST / suppressed with feedback |
//
// Computed styles are display fill-in only — they never become “set” through
// this façade. Hand-authored nested CSS, custom queries, and complex/grouped
// selectors keep the existing AST fallback.

import { canonicalCompound } from './selectors'
import { stateForSelector, type StateKey } from './resolved'
import type { BreakpointId } from './types'

export type CreateWriteRoute =
  | { path: 'model'; selector: string; breakpoint: BreakpointId; state: StateKey }
  | { path: 'ast'; reason: 'custom-query' | 'nested' | 'complex-selector' }

export type CommitWriteRoute =
  | { path: 'model' }
  | { path: 'ast' }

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
