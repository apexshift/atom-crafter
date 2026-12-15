// Turn a selected element's identity into pickable tokens: its HTML tag (first),
// then its classes, then its data attributes — the set of things an embed
// selector can target. Used by the header ClassPicker.

import type { ClassToken } from '../components/ClassPicker'
import { isElementClass } from '../../../../shared/elementClass.ts'
import type { ElementSnapshot } from './types'
import { canonicalCompound } from './selectors'
import { hostClassToCss } from './embed-sources'

export const PENDING_ELEMENT_TOKEN = 'pending:element'

export type ChipRole = 'element' | 'class' | 'tag' | 'attribute' | 'combined'

export type ChipHome = 'element' | 'selector' | 'winners'

/** Build ordered tokens (tag → classes → data attributes) from a snapshot. */
export function snapshotTokens(snapshot: ElementSnapshot | undefined): ClassToken[] {
  if (!snapshot) return []
  const tokens: ClassToken[] = []

  // Tag first — when there is one. A component instance renders markup this
  // side can't see, so it has no tag of its own, and the node's KIND is not a
  // substitute: `component.card` is a selector for a `<component>` element,
  // which no page has. Such an element is matched by its classes alone.
  const tag = snapshot.tag
  if (tag) tokens.push({ name: `tag:${tag}`, label: tag, kind: 'tag' })

  // Then classes, in element order — each shown in its CSS form (`Div Block`
  // → `div-block`), de-duplicated. The snapshot keeps both the raw display name and
  // the CSS name to bridge matching; a chip must show ONE formatted class, never the
  // raw name (which would also compose an invalid selector like `.Div Block`).
  const seen = new Set<string>()
  snapshot.classes.forEach((cls) => {
    const compiled = hostClassToCss(cls)
    if (!compiled || seen.has(compiled)) return
    seen.add(compiled)
    tokens.push({ name: `class:${compiled}`, label: compiled, kind: 'class' })
  })

  // Then data attributes, sorted for stability.
  Object.keys(snapshot.attributes)
    .filter((key) => key.startsWith('data-'))
    .sort()
    .forEach((key) => tokens.push({ name: `attr:${key}`, label: key, kind: 'attribute' }))

  return tokens
}

/**
 * The class tokens (from `tokens`, in token order) named by a selector's subject
 * compound — the inverse of tokensToSelector for class selectors. Returns null
 * when the selector isn't a plain class chain on this element (has a class the
 * element lacks, or no classes at all), so the caller can leave the pick alone.
 */
export function selectorToClassTokens(selectorText: string, tokens: ClassToken[]): string[] | null {
  // The subject is the last compound (after any descendant / combinator).
  const subject = selectorText.split(/\s+|[>+~]/).filter(Boolean).pop() ?? ''
  const wanted = new Set([...subject.matchAll(/\.([\w-]+)/g)].map((m) => m[1].toLowerCase()))
  if (!wanted.size) return null
  const picked: string[] = []
  const matched = new Set<string>()
  for (const token of tokens) {
    if (token.kind !== 'class') continue
    const compiled = hostClassToCss(token.label ?? token.name.slice('class:'.length))
    if (wanted.has(compiled)) {
      picked.push(token.name)
      matched.add(compiled)
    }
  }
  // Every class the selector names must exist on the element, or we can't select it.
  return matched.size === wanted.size && picked.length ? picked : null
}

export function defaultSelectorTokens(tokens: ClassToken[]): string[] {
  const element = tokens.find((token) => token.kind === 'class' && isElementClass(token.label ?? ''))
  if (element) return [element.name]
  return tokens.length ? [PENDING_ELEMENT_TOKEN] : []
}

export function chipRole(text: string): ChipRole {
  if (text === 'element') return 'element'
  const canon = canonicalCompound(text)
  if (!canon.oneCompound) return 'combined'
  const classes = canon.tokens.filter((token) => token.startsWith('class:')).map((token) => token.slice('class:'.length))
  const hasTag = canon.tokens.some((token) => token.startsWith('tag:'))
  const hasAttr = canon.tokens.some((token) => token.startsWith('attr:'))
  if (classes.length > 1 || (classes.length > 0 && (hasTag || hasAttr))) return 'combined'
  if (classes.length === 1) return isElementClass(classes[0] ?? '') ? 'element' : 'class'
  if (hasAttr) return 'attribute'
  if (hasTag) return 'tag'
  return 'combined'
}

export function chipRank(text: string, classList: readonly string[], role?: ChipRole): [number, number, number] {
  const kind = role ?? chipRole(text)
  const pseudo = text.includes(':') ? 1 : 0
  if (kind === 'element') return [0, 0, pseudo]
  if (kind === 'class') {
    const name = text.startsWith('.') ? (text.slice(1).split(':')[0] ?? '') : ''
    const at = classList.indexOf(name)
    return [1, at < 0 ? classList.length : at, pseudo]
  }
  if (kind === 'tag') return [2, 0, pseudo]
  if (kind === 'attribute') return [3, 0, pseudo]
  return [4, 0, pseudo]
}

export function compareChipRank(a: [number, number, number], b: [number, number, number]): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

export function sharedClassNames(classLists: readonly (readonly string[])[]): string[] {
  const first = classLists[0]
  if (!first) return []
  const rest = classLists.slice(1)
  const seen = new Set<string>()
  const names: string[] = []
  for (const name of first) {
    if (!name || seen.has(name) || isElementClass(name)) continue
    if (!rest.every((list) => list.includes(name))) continue
    seen.add(name)
    names.push(name)
  }
  return names
}

export function chipSharedWithSelection(text: string, role: ChipRole | undefined, shared: ReadonlySet<string>): boolean {
  const kind = role ?? chipRole(text)
  if (kind === 'element' || kind === 'tag' || kind === 'attribute') return true
  const classes = canonicalCompound(text).tokens
    .filter((token) => token.startsWith('class:'))
    .map((token) => token.slice('class:'.length))
    .filter((name) => !isElementClass(name))
  if (classes.length === 0) return false
  return classes.every((name) => shared.has(name))
}

export function orderedChipTexts(
  chips: readonly { text: string; role?: ChipRole }[],
  classList: readonly string[],
): string[] {
  return [...chips]
    .sort((a, b) => compareChipRank(chipRank(a.text, classList, a.role), chipRank(b.text, classList, b.role)) || a.text.localeCompare(b.text))
    .map((chip) => chip.text)
}

export function clickChip(input: {
  home: ChipHome
  clickedRole: ChipRole
  clickedIsActive: boolean
}): ChipHome {
  if (input.clickedRole === 'element') return input.clickedIsActive ? 'winners' : 'element'
  return input.clickedIsActive ? 'element' : 'selector'
}

export function elementPresetState(
  current: '' | ':hover' | ':focus' | ':active',
  suffix: string,
): '' | ':hover' | ':focus' | ':active' | null {
  if (suffix !== ':hover' && suffix !== ':focus' && suffix !== ':active') return null
  return current === suffix ? '' : suffix
}

/** Compose a CSS selector from selected token names, honoring token order. */
export function tokensToSelector(selectedNames: string[], tokens: ClassToken[]): string {
  let selector = ''
  for (const token of tokens) {
    if (!selectedNames.includes(token.name)) continue
    const label = token.label ?? token.name
    if (token.kind === 'tag') selector += label
    else if (token.kind === 'attribute') selector += `[${label}]`
    else selector += `.${label}`
  }
  return selector
}
