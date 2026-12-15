import postcss from 'postcss'
import { isElementClass } from '../../../../shared/elementClass'
import { ELEMENT_STYLESHEET_REL } from '../../../../shared/cascadeLayers'
import type { NestStep } from './css'
import { stateForSelector, type StateKey } from './resolved'
import { writeModelValue, writeNestModelValue, type StyleValue } from './style-model'
import type { BreakpointDef } from './native-styles'
import type { BreakpointId } from './types'

export { ELEMENT_STYLESHEET_REL }

export type StyleWriteTarget = 'element' | 'shared'

export function styleWriteTarget(selector: string): StyleWriteTarget {
  const state = stateForSelector(selector)
  const base = (state ? selector.slice(0, -state.length) : selector).trim()
  const name = base.startsWith('.') ? base.slice(1) : ''
  return name !== '' && isElementClass(name) ? 'element' : 'shared'
}

const OVERRIDE_STATES: readonly StateKey[] = [':hover', ':focus', ':active']

export function elementOverrideNote(input: {
  activeSelector: string
  winnerSelector: string
  elementClass: string | null
}): { text: 'Overridden by this element'; jump: string } | null {
  const state = stateForSelector(input.activeSelector)
  if (!OVERRIDE_STATES.includes(state)) return null
  if (styleWriteTarget(input.activeSelector) !== 'shared') return null
  if (!input.elementClass || !isElementClass(input.elementClass)) return null
  const winnerState = stateForSelector(input.winnerSelector)
  const winnerBase = (winnerState ? input.winnerSelector.slice(0, -winnerState.length) : input.winnerSelector).trim()
  const winnerClass = winnerBase.startsWith('.') ? winnerBase.slice(1) : ''
  if (winnerClass !== input.elementClass) return null
  return { text: 'Overridden by this element', jump: `.${input.elementClass}${state}` }
}

export function commitStyleText(input: {
  css: string
  selector: string
  state: StateKey
  breakpoint: BreakpointId
  prop: string
  value: StyleValue
  defs: readonly BreakpointDef[]
  nest?: NestStep[] | null
}): string {
  const root = postcss.parse(input.css)
  if (input.nest && input.nest.length >= 2) {
    writeNestModelValue(root, input.nest, input.breakpoint, input.prop, input.value, input.defs)
  } else {
    writeModelValue(root, input.selector, input.breakpoint, input.state, input.prop, input.value, input.defs)
  }
  return root.toString()
}
