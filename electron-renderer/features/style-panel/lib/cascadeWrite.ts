import postcss from 'postcss'
import { isElementClass, mintElementClass } from '../../../../shared/elementClass'
import { ELEMENT_STYLESHEET_REL } from '../../../../shared/cascadeLayers'
import type { UndoCommand } from '../../../../engine/page/history'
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

export function planElementClassWrite(input: {
  classes: readonly string[]
  taken: ReadonlySet<string>
  state: StateKey
  live: boolean
}): { action: 'skip' } | { action: 'write'; minted: string | null; selector: string; state: StateKey } {
  if (input.live) return { action: 'skip' }
  const existing = input.classes.find((name) => isElementClass(name)) ?? null
  if (existing) return { action: 'write', minted: null, selector: `.${existing}`, state: input.state }
  const minted = mintElementClass(input.taken)
  return { action: 'write', minted, selector: `.${minted}`, state: input.state }
}

export function commitElementClassEdit(input: {
  css: string
  classes: readonly string[]
  taken: ReadonlySet<string>
  state: StateKey
  breakpoint: BreakpointId
  prop: string
  value: StyleValue
  defs: readonly BreakpointDef[]
  live: boolean
}): { css: string; minted: string | null; selector: string } {
  const plan = planElementClassWrite(input)
  if (plan.action === 'skip') return { css: input.css, minted: null, selector: '' }
  const css = commitStyleText({
    css: input.css,
    selector: plan.selector,
    state: plan.state,
    breakpoint: input.breakpoint,
    prop: input.prop,
    value: input.value,
    defs: input.defs,
  })
  return { css, minted: plan.minted, selector: `${plan.selector}${plan.state}` }
}

export function oneStyleEdit(
  page: UndoCommand,
  stylesheet: { undo: () => void | Promise<void>; redo: () => void | Promise<void> },
): UndoCommand {
  return {
    label: 'Edit styles',
    undo: async () => {
      await page.undo()
      await stylesheet.undo()
    },
    redo: async () => {
      await page.redo()
      await stylesheet.redo()
    },
  }
}
