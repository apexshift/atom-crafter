import { describe, expect, test } from 'vitest'
import postcss from 'postcss'
import { formatSelectionOutput } from '../../electron-renderer/features/style-panel/lib/selection-output'
import type { ResolvedProp, ResolvedStyle } from '../../electron-renderer/features/style-panel/lib/resolved'
import type { ParsedRule } from '../../electron-renderer/features/style-panel/lib/types'
import { STATES } from '../../electron-renderer/features/style-panel/lib/resolved'

function emptyResolved(overrides: Partial<ResolvedStyle> = {}): ResolvedStyle {
  return { props: new Map(), selectedRule: null, contexts: [''], states: STATES, ...overrides }
}

function selectedProp(prop: string, value: string, important = false): ResolvedProp {
  return {
    prop,
    source: 'selected',
    selectedOrigin: 'native',
    selectedValue: { value, important },
    winner: {
      selectorText: '.x',
      value,
      important,
      specificity: [0, 1, 0],
      layer: null,
      order: 0,
      ruleId: 'n',
      origin: 'native',
      isSelected: true,
      winning: true,
      complexOnly: false,
    },
    overridden: false,
    contributors: [],
  }
}

describe('formatSelectionOutput', () => {
  test('uses the live PostCSS rule when one is selected', () => {
    const root = postcss.parse('.card {\n  color: red;\n  display: flex;\n}')
    const node = root.first!
    const rule = {
      ruleId: 'r1',
      order: 0,
      embedKey: 'e',
      embedLabel: 'e',
      fromComponent: false,
      componentName: null,
      regionIndex: 0,
      node,
      selectorText: '.card',
      atContext: [],
      layer: null,
      selectors: [],
      declarations: [],
    } as ParsedRule
    expect(formatSelectionOutput(emptyResolved({ selectedRule: rule }), '.card')).toBe(
      '.card {\n  color: red;\n  display: flex;\n}',
    )
  })

  test('synthesizes selected props in outside-in order when there is no rule', () => {
    const props = new Map<string, ResolvedProp>([
      ['color', selectedProp('color', 'blue')],
      ['display', selectedProp('display', 'grid')],
      ['margin-top', selectedProp('margin-top', '8px')],
      ['position', selectedProp('position', 'relative')],
    ])
    expect(formatSelectionOutput(emptyResolved({ props }), '.item')).toBe(
      [
        '.item {',
        '  position: relative;',
        '  display: grid;',
        '  margin-top: 8px;',
        '  color: blue;',
        '}',
      ].join('\n'),
    )
  })

  test('marks !important and renders an empty rule when nothing is set', () => {
    const props = new Map<string, ResolvedProp>([
      ['opacity', selectedProp('opacity', '0.5', true)],
    ])
    expect(formatSelectionOutput(emptyResolved({ props }), '.fade')).toBe(
      '.fade {\n  opacity: 0.5 !important;\n}',
    )
    expect(formatSelectionOutput(emptyResolved(), '.empty')).toBe('.empty {\n}')
    expect(formatSelectionOutput(emptyResolved(), '')).toBe('/* No styles applied */')
  })
})
