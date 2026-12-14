// The responsive control indicator (#213): a magenta overlay on a canvas
// breakpoint button when that breakpoint has its OWN authored values that
// differ from the active canvas breakpoint — not when it merely inherits.

import { describe, expect, test } from 'vitest'
import { differingBreakpointIds, differingPropertyNames, displayedOf } from '../../electron-renderer/features/style-panel/lib/responsive-indicator'
import type { Contributor, ResolvedProp, ResolvedStyle } from '../../electron-renderer/features/style-panel/lib/resolved'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { bp } from '../helpers/breakpoints'

const contributor = (value: string, inherited = false): Contributor => ({
  selectorText: '.card',
  value,
  important: false,
  specificity: [0, 1, 0],
  layer: null,
  order: 0,
  ruleId: 'r',
  origin: 'embed',
  isSelected: !inherited,
  winning: true,
  complexOnly: false,
  inherited,
})

/** Authored-at-this-breakpoint style (own values). */
function ownStyle(props: Record<string, string>): ResolvedStyle {
  const map = new Map<string, ResolvedProp>()
  for (const [prop, value] of Object.entries(props)) {
    const w = contributor(value, false)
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

/** Inherited-only style — same displayed values, but nothing authored here. */
function inheritedStyle(props: Record<string, string>): ResolvedStyle {
  const map = new Map<string, ResolvedProp>()
  for (const [prop, value] of Object.entries(props)) {
    const w = contributor(value, true)
    map.set(prop, {
      prop,
      source: 'other',
      winner: w,
      overridden: false,
      contributors: [w],
    })
  }
  return { props: map, selectedRule: null, contexts: [], states: ['', ':hover', ':focus', ':active'] }
}

describe('differingBreakpointIds — own authored values only, not cascade inheritance', () => {
  test('a breakpoint whose own values match the viewed one is not listed', () => {
    expect(differingBreakpointIds(bp('desktop'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px' }) },
      { id: bp('tablet'), style: ownStyle({ width: '400px' }) },
    ])).toEqual([])
  })

  test('a breakpoint with its own differing value is listed', () => {
    expect(differingBreakpointIds(bp('desktop'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px' }) },
      { id: bp('tablet'), style: ownStyle({ width: '200px' }) },
    ])).toEqual(['tablet'])
  })

  test('narrower breakpoints that only inherit a tablet override are not listed', () => {
    // Desktop + Tablet authored; mobile-landscape / phone only inherit tablet's 200px.
    // Viewing desktop: only tablet gets a dot. Viewing tablet: only desktop.
    expect(differingBreakpointIds(bp('desktop'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px' }) },
      { id: bp('tablet'), style: ownStyle({ width: '200px' }) },
      { id: bp('mobile-landscape'), style: inheritedStyle({ width: '200px' }) },
      { id: bp('mobile-portrait'), style: inheritedStyle({ width: '200px' }) },
    ])).toEqual(['tablet'])

    expect(differingBreakpointIds(bp('tablet'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px' }) },
      { id: bp('tablet'), style: ownStyle({ width: '200px' }) },
      { id: bp('mobile-landscape'), style: inheritedStyle({ width: '200px' }) },
      { id: bp('mobile-portrait'), style: inheritedStyle({ width: '200px' }) },
    ])).toEqual(['desktop'])
  })

  test('the viewed breakpoint itself is never listed', () => {
    expect(differingBreakpointIds(bp('tablet'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px' }) },
      { id: bp('tablet'), style: ownStyle({ width: '200px' }) },
    ])).toEqual(['desktop'])
  })

  test('an arbitrary project-owned list is compared the same way as the defaults', () => {
    expect(differingBreakpointIds(bp('wide'), [
      { id: bp('wide'), style: ownStyle({ width: '400px' }) },
      { id: bp('narrow'), style: ownStyle({ width: '120px' }) },
    ])).toEqual(['narrow'])
  })

  test('paused breakpoints are omitted from magenta dots (#796)', () => {
    expect(differingBreakpointIds(bp('desktop'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px' }) },
      { id: bp('tablet'), style: ownStyle({ width: '200px' }) },
    ], { pausedIds: [bp('tablet')] })).toEqual([])

    expect(differingBreakpointIds(bp('desktop'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px' }) },
      { id: bp('tablet'), style: ownStyle({ width: '200px' }) },
      { id: bp('mobile-portrait'), style: ownStyle({ width: '100px' }) },
    ], { pausedIds: new Set([bp('tablet')]) })).toEqual(['mobile-portrait'])
  })
})

describe('differingPropertyNames — property-row magenta dots (#801)', () => {
  test('lists props whose own authored value differs at another breakpoint', () => {
    expect(differingPropertyNames(bp('desktop'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px', color: 'red' }) },
      { id: bp('tablet'), style: ownStyle({ width: '200px', color: 'red' }) },
    ]).sort()).toEqual(['width'])
  })

  test('does not list props that only inherit at narrower breakpoints', () => {
    expect(differingPropertyNames(bp('desktop'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px' }) },
      { id: bp('tablet'), style: ownStyle({ width: '200px' }) },
      { id: bp('mobile-portrait'), style: inheritedStyle({ width: '200px' }) },
    ]).sort()).toEqual(['width'])
  })

  test('omits paused breakpoints from property-row dots', () => {
    expect(differingPropertyNames(bp('desktop'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px', color: 'red' }) },
      { id: bp('tablet'), style: ownStyle({ width: '200px' }) },
      { id: bp('mobile-portrait'), style: ownStyle({ color: 'blue' }) },
    ], { pausedIds: [bp('tablet')] }).sort()).toEqual(['color'])

    expect(differingPropertyNames(bp('desktop'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px' }) },
      { id: bp('tablet'), style: ownStyle({ width: '200px' }) },
    ], { pausedIds: new Set([bp('tablet')]) })).toEqual([])
  })

  test('a prop matching everywhere with own values is not listed', () => {
    expect(differingPropertyNames(bp('desktop'), [
      { id: bp('desktop'), style: ownStyle({ width: '400px' }) },
      { id: bp('tablet'), style: ownStyle({ width: '400px' }) },
    ])).toEqual([])
  })
})

describe('displayedOf', () => {
  test('uses the picked selector\'s value when it sets the property, else the cascade winner', () => {
    expect(displayedOf(undefined)).toBe(null)
    const w = contributor('blue')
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
  test('PreviewPane paints the reused section-block-dot over a breakpoint button', () => {
    const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../electron-renderer/app/canvas/PreviewPane.tsx'), 'utf8')
    expect(src).toContain('section-block-dot')
    expect(src).toContain('is-responsive')
    expect(src).toContain('differingBreakpoints')
  })

  test('the overlay uses --color-tag-bg, not blue or orange', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../electron-renderer/app/canvas/PreviewPane.css'), 'utf8')
    const rule = css.match(/\.breakpoint-btns[\s\S]*?\.section-block-dot\.is-responsive\s*\{[^}]+\}/)?.[0] ?? ''
    expect(rule).toContain('--color-tag-bg')
    expect(rule).not.toContain('--color-info')
    expect(rule).not.toContain('--color-prop-orange')
  })
})
