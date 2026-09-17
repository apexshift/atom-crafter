// The responsive control indicator (#213): a magenta overlay on a canvas
// breakpoint button when that breakpoint would render the selected element
// differently than the active canvas breakpoint ("differs from here").

import { afterEach, describe, expect, test } from 'vitest'
import { setBreakpoints } from '../src/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS } from '../shared/breakpoints.mjs'
import { differingBreakpointIds, displayedOf } from '../src/style-panel/lib/responsive-indicator'
import type { ResolvedProp, ResolvedStyle } from '../src/style-panel/lib/resolved'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

afterEach(() => {
  setBreakpoints(DEFAULT_BREAKPOINTS)
})

const winner = (value: string): ResolvedProp['winner'] => ({
  selectorText: '.card',
  value,
  important: false,
  specificity: [0, 1, 0],
  order: 0,
  ruleId: 'r',
  origin: 'embed',
  isSelected: true,
  winning: true,
  complexOnly: false,
})

function style(props: Record<string, string>): ResolvedStyle {
  const map = new Map<string, ResolvedProp>()
  for (const [prop, value] of Object.entries(props)) {
    const w = winner(value)
    map.set(prop, {
      prop,
      source: 'selected',
      selectedValue: { value, important: false },
      winner: w,
      overridden: false,
      contributors: [w],
    })
  }
  return { props: map, selectedRule: null, contexts: [], states: ['', ':hover', ':focus', ':active'] }
}

describe('differingBreakpointIds — which canvas buttons carry the overlay', () => {
  test('a breakpoint whose resolved values match the viewed one is not listed', () => {
    expect(differingBreakpointIds('desktop', [
      { id: 'desktop', style: style({ width: '400px' }) },
      { id: 'tablet', style: style({ width: '400px' }) },
    ])).toEqual([])
  })

  test('a breakpoint that would render a different value is listed', () => {
    expect(differingBreakpointIds('desktop', [
      { id: 'desktop', style: style({ width: '400px' }) },
      { id: 'tablet', style: style({ width: '200px' }) },
    ])).toEqual(['tablet'])
  })

  test('the viewed breakpoint itself is never listed', () => {
    expect(differingBreakpointIds('tablet', [
      { id: 'desktop', style: style({ width: '400px' }) },
      { id: 'tablet', style: style({ width: '200px' }) },
    ])).toEqual(['desktop'])
  })

  test('a property set only at another breakpoint counts as different', () => {
    expect(differingBreakpointIds('desktop', [
      { id: 'desktop', style: style({}) },
      { id: 'tablet', style: style({ color: 'blue' }) },
    ])).toEqual(['tablet'])
  })

  test('an arbitrary project-owned list is compared the same way as the defaults', () => {
    setBreakpoints([
      { id: 'wide', label: 'Wide', maxWidth: null, base: true },
      { id: 'narrow', label: 'Narrow', maxWidth: 600 },
    ])
    expect(differingBreakpointIds('wide', [
      { id: 'wide', style: style({ width: '400px' }) },
      { id: 'narrow', style: style({ width: '120px' }) },
    ])).toEqual(['narrow'])
  })
})

describe('displayedOf', () => {
  test('uses the picked selector\'s value when it sets the property, else the cascade winner', () => {
    expect(displayedOf(undefined)).toBe(null)
    const w = winner('blue')
    const selected: ResolvedProp = {
      prop: 'color',
      source: 'selected',
      selectedValue: { value: 'red', important: true },
      winner: w,
      overridden: false,
      contributors: [w],
    }
    expect(displayedOf(selected)).toEqual({ value: 'red', important: true })
    expect(displayedOf({ ...selected, source: 'other', selectedValue: undefined })).toEqual({ value: 'blue', important: false })
  })
})

describe('the magenta overlay lives on the canvas breakpoint buttons', () => {
  test('PreviewPane paints the reused section-block-dot over a device button', () => {
    const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/panels/PreviewPane.jsx'), 'utf8')
    expect(src).toContain('section-block-dot')
    expect(src).toContain('is-responsive')
    expect(src).toContain('differingBreakpoints')
  })

  test('the overlay uses --color-tag-bg, not blue or orange', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/styles.css'), 'utf8')
    const rule = css.match(/\.device-btns[\s\S]*?\.section-block-dot\.is-responsive\s*\{[^}]+\}/)?.[0] ?? ''
    expect(rule).toContain('--color-tag-bg')
    expect(rule).not.toContain('--color-info')
    expect(rule).not.toContain('--color-prop-orange')
  })
})
