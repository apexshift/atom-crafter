// consumer: style-panel — resolveStyle (side reads) and useRuleEdits (side writes).
// Box shorthands — `padding`, `margin`, `inset` — and the four sides they set.
//
// The panel reads and edits one side at a time (`padding-top`, …), but authors
// write the shorthand. The panel parses the source text with PostCSS, not the
// browser's CSSOM, so nothing split a shorthand into its sides: every side read
// as unset (0). This module splits a shorthand's text into sides — `var()`
// references and other functions kept whole — and, on a write, edits the side
// inside the shorthand instead of fighting it with a longhand.

import type { Declaration, Rule } from 'postcss'

const SIDES = ['top', 'right', 'bottom', 'left'] as const

/** Each box shorthand's four longhands, in top/right/bottom/left order. */
const BOX_SHORTHANDS: Record<string, readonly string[]> = {
  padding: SIDES.map((s) => `padding-${s}`),
  margin: SIDES.map((s) => `margin-${s}`),
  inset: SIDES,
}

/** Two-axis logical pair shorthands → start/end longhands. */
const PAIR_SHORTHANDS: Record<string, readonly string[]> = {
  'padding-block': ['padding-block-start', 'padding-block-end'],
  'padding-inline': ['padding-inline-start', 'padding-inline-end'],
  'margin-block': ['margin-block-start', 'margin-block-end'],
  'margin-inline': ['margin-inline-start', 'margin-inline-end'],
}

const normProp = (prop: string) => prop.trim().toLowerCase()

/** The shorthand a side longhand belongs to, and which side it is (0–3). */
function shorthandOf(prop: string): { shorthand: string; index: number } | null {
  const key = normProp(prop)
  for (const [shorthand, longhands] of Object.entries(BOX_SHORTHANDS)) {
    const index = longhands.indexOf(key)
    if (index !== -1) return { shorthand, index }
  }
  return null
}

/** Split on top-level whitespace, keeping `var(--a, 1px 2px)` / `calc(…)` whole. */
function topLevelTokens(value: string): string[] {
  const tokens: string[] = []
  let depth = 0
  let current = ''
  for (const ch of value.trim()) {
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    if (depth === 0 && /\s/.test(ch)) {
      if (current) tokens.push(current)
      current = ''
    } else current += ch
  }
  if (current) tokens.push(current)
  return tokens
}

/** A shorthand value as its four sides (top, right, bottom, left), or null when it
 *  isn't 1–4 values. A lone `var()` is read as one value on all four sides — what a
 *  spacing token holds; one holding several values would read wrong, but showing
 *  it beats showing 0. */
export function splitBoxValue(value: string): [string, string, string, string] | null {
  const t = topLevelTokens(value)
  switch (t.length) {
    case 1: return [t[0], t[0], t[0], t[0]]
    case 2: return [t[0], t[1], t[0], t[1]]
    case 3: return [t[0], t[1], t[2], t[1]]
    case 4: return [t[0], t[1], t[2], t[3]]
    default: return null
  }
}

/** Four sides back to the shortest shorthand value that means the same. Always
 *  the shortest: the panel writes several sides one after another (Shift-drag
 *  sets all four), so keeping "at least as many values as before" ratcheted
 *  `padding: a b` up to `x x x x`. */
export function joinBoxValue([top, right, bottom, left]: readonly string[]): string {
  let count = 4
  if (right === left) count = top === bottom ? (top === right ? 1 : 2) : 3
  return [top, right, bottom, left].slice(0, count).join(' ')
}

/**
 * A rule's declarations with every splittable box shorthand replaced, in place,
 * by its four side longhands — so "last one wins" across shorthand and longhand
 * keeps working on the result. Everything else (the shorthand included, for the
 * catch-all list) passes through.
 */
/** A 1–2 value pair shorthand (`padding-inline: a` / `a b`) as [start, end]. */
function splitPairValue(value: string): [string, string] | null {
  const t = topLevelTokens(value)
  if (t.length === 1) return [t[0], t[0]]
  if (t.length === 2) return [t[0], t[1]]
  return null
}

export function withBoxSides<D extends { prop: string; value: string; important: boolean }>(
  decls: readonly D[],
): Array<{ prop: string; value: string; important: boolean }> {
  const out: Array<{ prop: string; value: string; important: boolean }> = []
  for (const decl of decls) {
    out.push(decl)
    const key = normProp(decl.prop)
    const boxLonghands = BOX_SHORTHANDS[key]
    const boxSides = boxLonghands ? splitBoxValue(decl.value) : null
    if (boxLonghands && boxSides) {
      boxLonghands.forEach((prop, i) => out.push({ prop, value: boxSides[i], important: decl.important }))
      continue
    }
    const pairLonghands = PAIR_SHORTHANDS[key]
    const pairSides = pairLonghands ? splitPairValue(decl.value) : null
    if (pairLonghands && pairSides) {
      pairLonghands.forEach((prop, i) => out.push({ prop, value: pairSides[i], important: decl.important }))
    }
  }
  return out
}

// ─────────────────────────────── Writes ───────────────────────────────

const ownDecls = (rule: Rule): Declaration[] => {
  const out: Declaration[] = []
  rule.each((child) => { if (child.type === 'decl') out.push(child) })
  return out
}

type GoverningShorthand = {
  decl: Declaration
  sides: [string, string, string, string]
  /** Which side `prop` is (0–3, top/right/bottom/left). */
  index: number
  longhands: readonly string[]
}

/** The rule's shorthand that decides `prop` — of the declarations touching that
 *  side, the winner (last `!important` one, else last) is a splittable shorthand.
 *  Null when a longhand (or nothing) decides it. */
function governingShorthand(rule: Rule, prop: string): GoverningShorthand | null {
  const side = shorthandOf(prop)
  if (!side) return null
  const key = normProp(prop)
  const touching = ownDecls(rule).filter((d) => [key, side.shorthand].includes(normProp(d.prop)))
  const winner = touching.filter((d) => d.important).pop() ?? touching.pop()
  if (!winner || normProp(winner.prop) !== side.shorthand) return null
  const sides = splitBoxValue(winner.value)
  return sides ? { decl: winner, sides, index: side.index, longhands: BOX_SHORTHANDS[side.shorthand] } : null
}

/** The side's value when a shorthand in the rule decides it, else null. */
export function boxSideValue(rule: Rule, prop: string): { value: string; important: boolean } | null {
  const found = governingShorthand(rule, prop)
  return found ? { value: found.sides[found.index], important: !!found.decl.important } : null
}

/**
 * Set one side when a shorthand in the rule is what decides it: rewrite that
 * side inside the shorthand, keeping the author's form. Returns false (nothing
 * changed) when no shorthand decides the side, or when the `!important` differs —
 * a shorthand carries one flag for all four sides, so the caller writes a
 * longhand instead.
 */
export function setBoxSide(rule: Rule, prop: string, value: string, important: boolean): boolean {
  const found = governingShorthand(rule, prop)
  if (!found || !!found.decl.important !== important) return false
  const sides = [...found.sides]
  sides[found.index] = value.trim()
  found.decl.value = joinBoxValue(sides)
  rule.raws.semicolon = true
  return true
}

/**
 * Clear sides that a shorthand decides. A shorthand can't leave a side unset, so
 * it's replaced, where it stands, by longhands for the sides that remain (or
 * removed when none do). Returns the props it handled; the caller still removes
 * any plain longhands for them.
 */
export function clearBoxSides(rule: Rule, props: readonly string[]): string[] {
  const handled: string[] = []
  for (const prop of props) {
    const found = governingShorthand(rule, prop)
    if (!found) continue
    // Every requested side this same shorthand decides goes in one split.
    const clearing = new Set(
      props.filter((p) => governingShorthand(rule, p)?.decl === found.decl).map(normProp),
    )
    const keep = found.longhands
      .map((longhand, i) => ({ longhand, value: found.sides[i] }))
      .filter(({ longhand }) => !clearing.has(longhand))
    for (const { longhand, value } of keep) {
      found.decl.cloneBefore({ prop: longhand, value })
    }
    found.decl.remove()
    handled.push(...clearing)
  }
  if (handled.length) rule.raws.semicolon = true
  return handled
}
