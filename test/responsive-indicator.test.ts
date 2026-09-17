// The responsive control indicator (#213): a control carries a magenta
// section-block-dot only when some other breakpoint would actually render a
// different value than the one currently on screen ("differs from here").
//
// Pure: given each breakpoint's displayed value (the same cascade reading
// resolved.ts already does), should the dot show, and which breakpoints
// belong in the provenance list? The shared breakpoint list is an arbitrary
// project-owned set, not a fixed scale.

import { afterEach, describe, expect, test } from 'vitest'
import { setBreakpoints } from '../src/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS } from '../shared/breakpoints.mjs'
import {
  breakpointContributors,
  breakpointValuesFor,
  differsFromHere,
  displayedOf,
  type BreakpointReading,
} from '../src/style-panel/lib/responsive-indicator'
import type { ResolvedProp } from '../src/style-panel/lib/resolved'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

afterEach(() => {
  setBreakpoints(DEFAULT_BREAKPOINTS)
})

const val = (value: string, important = false) => ({ value, important })

function reading(partial: Partial<BreakpointReading> & Pick<BreakpointReading, 'breakpoint' | 'label' | 'contextKey'>): BreakpointReading {
  return {
    displayed: null,
    own: false,
    ...partial,
  }
}

describe('differsFromHere — the dot\'s one trigger mode', () => {
  test('the dot shows only when another breakpoint would render a different value', () => {
    const desktopRedTabletBlue = breakpointValuesFor('', [
      reading({ breakpoint: 'desktop', label: 'Desktop', contextKey: '', displayed: val('red'), own: true }),
      reading({ breakpoint: 'tablet', label: 'Tablet portrait', contextKey: 'bp:tablet', displayed: val('blue'), own: true }),
    ])
    expect(differsFromHere(val('red'), desktopRedTabletBlue)).toBe(true)

    const desktopRedTabletInherits = breakpointValuesFor('', [
      reading({ breakpoint: 'desktop', label: 'Desktop', contextKey: '', displayed: val('red'), own: true }),
      reading({ breakpoint: 'tablet', label: 'Tablet portrait', contextKey: 'bp:tablet', displayed: val('red'), own: false }),
    ])
    expect(differsFromHere(val('red'), desktopRedTabletInherits)).toBe(false)
  })

  test('an unset current view differs from a breakpoint that sets a value', () => {
    const values = breakpointValuesFor('', [
      reading({ breakpoint: 'desktop', label: 'Desktop', contextKey: '', displayed: null, own: false }),
      reading({ breakpoint: 'tablet', label: 'Tablet portrait', contextKey: 'bp:tablet', displayed: val('blue'), own: true }),
    ])
    expect(differsFromHere(null, values)).toBe(true)
  })

  test('the same authored value with !important on one breakpoint still differs', () => {
    const values = breakpointValuesFor('', [
      reading({ breakpoint: 'desktop', label: 'Desktop', contextKey: '', displayed: val('red'), own: true }),
      reading({ breakpoint: 'tablet', label: 'Tablet portrait', contextKey: 'bp:tablet', displayed: val('red', true), own: true }),
    ])
    expect(differsFromHere(val('red'), values)).toBe(true)
  })

  test('an arbitrary project-owned list is compared the same way as the defaults', () => {
    setBreakpoints([
      { id: 'wide', label: 'Wide', maxWidth: null, base: true },
      { id: 'narrow', label: 'Narrow', maxWidth: 600 },
    ])
    const values = breakpointValuesFor('', [
      reading({ breakpoint: 'wide', label: 'Wide', contextKey: '', displayed: val('16px'), own: true }),
      reading({ breakpoint: 'narrow', label: 'Narrow', contextKey: 'bp:narrow', displayed: val('12px'), own: true }),
    ])
    expect(differsFromHere(val('16px'), values)).toBe(true)
    const same = breakpointValuesFor('', [
      reading({ breakpoint: 'wide', label: 'Wide', contextKey: '', displayed: val('16px'), own: true }),
      reading({ breakpoint: 'narrow', label: 'Narrow', contextKey: 'bp:narrow', displayed: val('16px'), own: false }),
    ])
    expect(differsFromHere(val('16px'), same)).toBe(false)
  })
})

describe('displayedOf — the value the control is showing', () => {
  test('uses the picked selector\'s value when it sets the property, else the cascade winner', () => {
    expect(displayedOf(undefined)).toBe(null)
    const winner = {
      selectorText: '.other',
      value: 'blue',
      important: false,
      specificity: [0, 1, 0] as const,
      order: 0,
      ruleId: 'r1',
      origin: 'embed' as const,
      isSelected: false,
      winning: true,
      complexOnly: false,
    }
    const selected: ResolvedProp = {
      prop: 'color',
      source: 'selected',
      selectedValue: { value: 'red', important: true },
      winner,
      overridden: false,
      contributors: [winner],
    }
    expect(displayedOf(selected)).toEqual({ value: 'red', important: true })
    const other: ResolvedProp = { ...selected, source: 'other', selectedValue: undefined }
    expect(displayedOf(other)).toEqual({ value: 'blue', important: false })
  })
})

describe('breakpointContributors — provenance rows for breakpoints that authored a value', () => {
  test('only own values become rows; the viewed breakpoint is the editing row', () => {
    const values = breakpointValuesFor('', [
      reading({ breakpoint: 'desktop', label: 'Desktop', contextKey: '', displayed: val('red'), own: true }),
      reading({ breakpoint: 'tablet', label: 'Tablet portrait', contextKey: 'bp:tablet', displayed: val('blue'), own: true }),
      reading({ breakpoint: 'mobile-landscape', label: 'Mobile landscape', contextKey: 'bp:mobile-landscape', displayed: val('blue'), own: false }),
    ])
    const rows = breakpointContributors(values)
    expect(rows.map((c) => [c.breakpoint, c.value, c.editing, c.origin])).toEqual([
      ['desktop', 'red', true, 'breakpoint'],
      ['tablet', 'blue', undefined, 'breakpoint'],
    ])
    expect(rows[0].breakpointLabel).toBe('Desktop')
    expect(rows[1].breakpointContextKey).toBe('bp:tablet')
  })
})

describe('the magenta token', () => {
  test('the reused section-block-dot paints with --color-tag-bg, not blue or orange', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/style-panel/embed-editor.css'), 'utf8')
    const rule = css.match(/\.section-block-dot\.is-responsive\s*\{[^}]+\}/)?.[0] ?? ''
    expect(rule).toContain('--color-tag-bg')
    expect(rule).not.toContain('--color-info')
    expect(rule).not.toContain('--color-prop-orange')
  })
})
