import { isElementClass } from '../../../../shared/elementClass.ts'
import { stateForSelector, type ResolvedProp } from './resolved'
import { canonicalCompound } from './selectors'

export type Override = { byElement: boolean; label: string; jumpTo: string }

export function overrideOf(resolved: ResolvedProp | undefined): Override | null {
  if (!resolved?.overridden) return null
  const winner = resolved.winner.selectorText
  const elementClass = canonicalCompound(winner).tokens
    .map((token) => (token.startsWith('class:') ? token.slice('class:'.length) : ''))
    .find(isElementClass)
  if (!elementClass) return { byElement: false, label: `Overridden by ${winner}`, jumpTo: winner }
  const editing = resolved.contributors.find((contributor) => contributor.editing)?.selectorText ?? winner
  return {
    byElement: true,
    label: 'Overridden by this element',
    jumpTo: `.${elementClass}${stateForSelector(editing)}${canonicalCompound(editing).pseudoElement}`,
  }
}
