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

/** The shorthand a side longhand belongs to, and which side it is (0–3). */
function shorthandOf(prop: string): { shorthand: string; index: number } | null {
  const key = prop.trim().toLowerCase()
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
 *  isn't 1–4 values. A lone `var()` could stand for several values, so it can't be
 *  split. */
export function splitBoxValue(value: string): [string, string, string, string] | null {
  const t = topLevelTokens(value)
  if (t.length === 1 && /^var\(/i.test(t[0])) return null
  switch (t.length) {
    case 1: return [t[0], t[0], t[0], t[0]]
    case 2: return [t[0], t[1], t[0], t[1]]
    case 3: return [t[0], t[1], t[2], t[1]]
    case 4: return [t[0], t[1], t[2], t[3]]
    default: return null
  }
}

/** Four sides back to the shortest shorthand value that means the same. */
export function joinBoxValue([top, right, bottom, left]: readonly string[]): string {
  if (right === left) {
    if (top === bottom) return top === right ? top : `${top} ${right}`
    return `${top} ${right} ${bottom}`
  }
  return `${top} ${right} ${bottom} ${left}`
}

/**
 * A rule's declarations with every splittable box shorthand replaced, in place,
 * by its four side longhands — so "last one wins" across shorthand and longhand
 * keeps working on the result. Everything else (the shorthand included, for the
 * catch-all list) passes through.
 */
export function withBoxSides<D extends { prop: string; value: string; important: boolean }>(
  decls: readonly D[],
): Array<{ prop: string; value: string; important: boolean }> {
  const out: Array<{ prop: string; value: string; important: boolean }> = []
  for (const decl of decls) {
    out.push(decl)
    const longhands = BOX_SHORTHANDS[decl.prop]
    const sides = longhands ? splitBoxValue(decl.value) : null
    if (!longhands || !sides) continue
    longhands.forEach((prop, i) => out.push({ prop, value: sides[i], important: decl.important }))
  }
  return out
}

// ─────────────────────────────── Writes ───────────────────────────────

const ownDecls = (rule: Rule): Declaration[] => {
  const out: Declaration[] = []
  rule.each((child) => { if (child.type === 'decl') out.push(child) })
  return out
}

/** The rule's shorthand that decides `prop` — the last declaration touching that
 *  side is a splittable shorthand — with its sides. Null when a longhand (or
 *  nothing) decides it. */
function governingShorthand(rule: Rule, prop: string) {
  const of = shorthandOf(prop)
  if (!of) return null
  const key = prop.trim().toLowerCase()
  const last = ownDecls(rule)
    .filter((d) => {
      const p = d.prop.trim().toLowerCase()
      return p === key || p === of.shorthand
    })
    .pop()
  if (!last || last.prop.trim().toLowerCase() !== of.shorthand) return null
  const sides = splitBoxValue(last.value)
  return sides ? { decl: last, sides, index: of.index, longhands: BOX_SHORTHANDS[of.shorthand] } : null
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
    const clearing = new Set(
      props.filter((p) => governingShorthand(rule, p)?.decl === found.decl).map((p) => p.trim().toLowerCase()),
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
