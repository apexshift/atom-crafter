// The project-owned breakpoint list, as native-styles.ts consumes it (#210 / #791).
//
// Pure helpers take an explicit BreakpointDef[] — there is no module-global live
// list. Injecting a different list changes media attribution and cascade without
// mutating ambient state.

import { describe, expect, test } from 'vitest'
import {
  baseBreakpoint,
  breakpointCascade,
  breakpointDefsFrom,
  breakpointLabel,
  breakpointTier,
  mediaAttributionChanged,
  mediaParamsForBreakpoint,
} from '../../electron-renderer/features/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS, isValidBreakpointList } from '../../shared/breakpoints.ts'
import { bp } from '../helpers/breakpoints'

const DEFAULT_DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS)

describe('breakpointDefsFrom — explicit list, no ambient binding', () => {
  test('defaults match the Bricks-matched seed list', () => {
    expect(DEFAULT_DEFS.map((d) => d.id)).toEqual(['desktop', 'tablet', 'mobile-landscape', 'mobile-portrait'])
  })

  test('a canvas breakpoint\'s maxWidth becomes its (max-width) media query', () => {
    expect(mediaParamsForBreakpoint(bp('tablet'), DEFAULT_DEFS)).toBe('(max-width: 991px)')
    expect(mediaParamsForBreakpoint(bp('mobile-landscape'), DEFAULT_DEFS)).toBe('(max-width: 767px)')
    expect(mediaParamsForBreakpoint(bp('mobile-portrait'), DEFAULT_DEFS)).toBe('(max-width: 479px)')
    expect(mediaParamsForBreakpoint(bp('desktop'), DEFAULT_DEFS)).toBeNull()
  })

  test('injecting a list changes attribution without a global mutate', () => {
    const defs = breakpointDefsFrom([
      { id: bp('wide'), label: 'Wide', maxWidth: null, base: true },
      { id: bp('narrow'), label: 'Narrow', maxWidth: 600 },
    ])
    expect(defs.map((d) => d.id)).toEqual(['wide', 'narrow'])
    expect(baseBreakpoint(defs).id).toBe('wide')
    expect(mediaParamsForBreakpoint(bp('narrow'), defs)).toBe('(max-width: 600px)')
    // Defaults are untouched — callers pass their own list.
    expect(mediaParamsForBreakpoint(bp('tablet'), DEFAULT_DEFS)).toBe('(max-width: 991px)')
  })

  test('base can be any entry, not only the widest', () => {
    const defs = breakpointDefsFrom([
      { id: bp('a'), label: 'A', maxWidth: 900 },
      { id: bp('b'), label: 'B', maxWidth: 600, base: true },
      { id: bp('c'), label: 'C', maxWidth: 300 },
    ])
    expect(baseBreakpoint(defs).id).toBe('b')
    expect(breakpointCascade(bp('a'), defs)).toEqual(['b', 'a'])
    expect(breakpointCascade(bp('c'), defs)).toEqual(['b', 'c'])
    expect(breakpointTier(bp('a'), defs)).toBe(1)
    expect(breakpointTier(bp('b'), defs)).toBe(0)
  })

  test('breakpointLabel reads off the injected list', () => {
    const defs = breakpointDefsFrom([{ id: bp('solo'), label: 'Solo', maxWidth: null, base: true }])
    expect(breakpointLabel(bp('solo'), defs)).toBe('Solo')
    expect(breakpointLabel(bp('missing'), defs)).toBe('missing')
  })

  test('flipping base reverses cascade direction: wider tiers become min-width', () => {
    const defs = breakpointDefsFrom([
      { id: bp('desktop'), label: 'Desktop', maxWidth: null },
      { id: bp('tablet'), label: 'Tablet', maxWidth: 991 },
      { id: bp('mobile-landscape'), label: 'Mobile L', maxWidth: 767 },
      { id: bp('mobile-portrait'), label: 'Mobile P', maxWidth: 479, base: true },
    ])
    expect(mediaParamsForBreakpoint(bp('mobile-portrait'), defs)).toBeNull()
    expect(mediaParamsForBreakpoint(bp('mobile-landscape'), defs)).toBe('(min-width: 480px)')
    expect(mediaParamsForBreakpoint(bp('tablet'), defs)).toBe('(min-width: 768px)')
    expect(mediaParamsForBreakpoint(bp('desktop'), defs)).toBe('(min-width: 992px)')
  })

  test('paused is carried onto BreakpointDef so the compiler can skip the tier', () => {
    const defs = breakpointDefsFrom([
      { id: bp('desktop'), label: 'Desktop', maxWidth: null, base: true },
      { id: bp('tablet'), label: 'Tablet', maxWidth: 991, paused: true },
    ])
    expect(defs.find((d) => d.id === 'tablet')!.paused).toBe(true)
    expect(defs.find((d) => d.id === 'desktop')!.paused).toBeUndefined()
  })
})

describe('mediaAttributionChanged — width / reorder / neighbors (#793)', () => {
  test('label or icon edits do not count as media changes', () => {
    const next = DEFAULT_BREAKPOINTS.map((bp) =>
      bp.id === 'tablet' ? { ...bp, label: 'Tab', icon: 'monitor' } : bp,
    )
    expect(mediaAttributionChanged(DEFAULT_BREAKPOINTS, next)).toBe(false)
  })

  test('changing maxWidth counts as a media change', () => {
    const next = DEFAULT_BREAKPOINTS.map((bp) =>
      bp.id === 'tablet' ? { ...bp, maxWidth: 800 } : bp,
    )
    expect(mediaAttributionChanged(DEFAULT_BREAKPOINTS, next)).toBe(true)
  })

  test('reordering that changes cascade media counts', () => {
    // Wider-than-base tiers use min-width from the next-narrower neighbor — swap
    // changes those strings even when each row's maxWidth is unchanged.
    const list = [
      { id: bp('desktop'), label: 'Desktop', maxWidth: null },
      { id: bp('tablet'), label: 'Tablet', maxWidth: 991 },
      { id: bp('mobile-portrait'), label: 'Mobile P', maxWidth: 479, base: true },
    ]
    const reordered = [list[1], list[0], list[2]]
    expect(mediaAttributionChanged(list, reordered)).toBe(true)
  })

  test('adding a breakpoint alone does not count (no shared id media change)', () => {
    const next = [
      ...DEFAULT_BREAKPOINTS,
      { id: bp('wide'), label: 'Wide', maxWidth: 1400, icon: 'monitor' },
    ]
    expect(mediaAttributionChanged(DEFAULT_BREAKPOINTS, next)).toBe(false)
  })
})

describe('isValidBreakpointList — guards baseBreakpoint() against a bad file', () => {
  test('the Bricks-matched defaults are valid', () => {
    expect(isValidBreakpointList(DEFAULT_BREAKPOINTS)).toBe(true)
  })

  test('rejects a non-array, an empty array, and a missing base flag', () => {
    expect(isValidBreakpointList(null)).toBe(false)
    expect(isValidBreakpointList({})).toBe(false)
    expect(isValidBreakpointList([])).toBe(false)
    expect(isValidBreakpointList([{ id: 'desktop', label: 'Desktop', maxWidth: null }])).toBe(false)
  })

  test('rejects more than one entry flagged base', () => {
    expect(isValidBreakpointList([
      { id: 'a', label: 'A', maxWidth: null, base: true },
      { id: 'b', label: 'B', maxWidth: 500, base: true },
    ])).toBe(false)
  })

  test('rejects an entry with a non-numeric, non-null maxWidth', () => {
    expect(isValidBreakpointList([
      { id: 'a', label: 'A', maxWidth: '500', base: true },
    ])).toBe(false)
  })

  test('accepts a reordered list with a non-widest entry flagged base', () => {
    expect(isValidBreakpointList([
      { id: 'a', label: 'A', maxWidth: 900 },
      { id: 'b', label: 'B', maxWidth: 600, base: true },
      { id: 'c', label: 'C', maxWidth: 300 },
    ])).toBe(true)
  })

  test('rejects duplicate maxWidth values (refuse — shared media attribution)', () => {
    expect(isValidBreakpointList([
      { id: 'a', label: 'A', maxWidth: null, base: true },
      { id: 'b', label: 'B', maxWidth: 600 },
      { id: 'c', label: 'C', maxWidth: 600 },
    ])).toBe(false)
  })

  test('rejects two entries that both fill the canvas (duplicate null maxWidth)', () => {
    expect(isValidBreakpointList([
      { id: 'a', label: 'A', maxWidth: null, base: true },
      { id: 'b', label: 'B', maxWidth: null },
    ])).toBe(false)
  })
})
