// The project-owned breakpoint list, as native-styles.ts consumes it (#210).
//
// setBreakpoints replaces the module's live BREAKPOINTS binding wholesale, so
// the cascade math (baseBreakpoint, breakpointTier, breakpointCascade) and
// the media-query lookup (mediaParamsForBreakpoint) track whatever list a
// project loaded from atomcrafter.breakpoints.json — the same list the canvas
// buttons render from — rather than a second, hardcoded scale.

import { afterEach, describe, expect, test } from 'vitest';
import {
  BREAKPOINTS,
  baseBreakpoint,
  breakpointCascade,
  breakpointLabel,
  breakpointTier,
  mediaParamsForBreakpoint,
  setBreakpoints,
} from '../src/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS, isValidBreakpointList } from '../shared/breakpoints.mjs'

afterEach(() => {
  // Every test starts from the Bricks-matched defaults, whatever the
  // previous test replaced the list with.
  setBreakpoints(DEFAULT_BREAKPOINTS)
})

describe('setBreakpoints — the shared list, live', () => {
  test('BREAKPOINTS starts out as the Bricks-matched defaults', () => {
    expect(BREAKPOINTS.map((bp) => bp.id)).toEqual(['desktop', 'tablet', 'mobile-landscape', 'mobile-portrait'])
  })

  test('a canvas breakpoint\'s maxWidth becomes its (max-width) media query', () => {
    expect(mediaParamsForBreakpoint('tablet')).toBe('(max-width: 991px)')
    expect(mediaParamsForBreakpoint('mobile-landscape')).toBe('(max-width: 767px)')
    expect(mediaParamsForBreakpoint('mobile-portrait')).toBe('(max-width: 479px)')
    // Desktop fills (maxWidth: null) — no media query, same as Base always had.
    expect(mediaParamsForBreakpoint('desktop')).toBeNull()
  })

  test('reassigning the list is a live binding — every reader sees the new list', () => {
    setBreakpoints([
      { id: 'wide', label: 'Wide', maxWidth: null, base: true },
      { id: 'narrow', label: 'Narrow', maxWidth: 600 },
    ])
    expect(BREAKPOINTS.map((bp) => bp.id)).toEqual(['wide', 'narrow'])
    expect(baseBreakpoint().id).toBe('wide')
    expect(mediaParamsForBreakpoint('narrow')).toBe('(max-width: 600px)')
  })

  test('base can be any entry, not only the widest', () => {
    setBreakpoints([
      { id: 'a', label: 'A', maxWidth: 900 },
      { id: 'b', label: 'B', maxWidth: 600, base: true },
      { id: 'c', label: 'C', maxWidth: 300 },
    ])
    expect(baseBreakpoint().id).toBe('b')
    // Position-based cascade (#209): tiers count outward from base in the
    // list's own order, not from a hardcoded "widest is base" assumption.
    expect(breakpointCascade('a')).toEqual(['b', 'a'])
    expect(breakpointCascade('c')).toEqual(['b', 'c'])
    expect(breakpointTier('a')).toBe(1)
    expect(breakpointTier('b')).toBe(0)
  })

  test('breakpointLabel reads off the current list', () => {
    setBreakpoints([{ id: 'solo', label: 'Solo', maxWidth: null, base: true }])
    expect(breakpointLabel('solo')).toBe('Solo')
    // Falls back to the raw id for one not in the list.
    expect(breakpointLabel('missing')).toBe('missing')
  })

  test('flipping base reverses cascade direction: wider tiers become min-width', () => {
    // Mobile portrait as base — everything to its left is wider and compiles
    // with min-width (next-narrower sibling's maxWidth + 1); narrower tiers
    // keep max-width. Base itself stays unqualified.
    setBreakpoints([
      { id: 'desktop', label: 'Desktop', maxWidth: null },
      { id: 'tablet', label: 'Tablet', maxWidth: 991 },
      { id: 'mobile-landscape', label: 'Mobile L', maxWidth: 767 },
      { id: 'mobile-portrait', label: 'Mobile P', maxWidth: 479, base: true },
    ])
    expect(mediaParamsForBreakpoint('mobile-portrait')).toBeNull()
    expect(mediaParamsForBreakpoint('mobile-landscape')).toBe('(min-width: 480px)')
    expect(mediaParamsForBreakpoint('tablet')).toBe('(min-width: 768px)')
    expect(mediaParamsForBreakpoint('desktop')).toBe('(min-width: 992px)')
  })

  test('paused is carried onto BreakpointDef so the compiler can skip the tier', () => {
    setBreakpoints([
      { id: 'desktop', label: 'Desktop', maxWidth: null, base: true },
      { id: 'tablet', label: 'Tablet', maxWidth: 991, paused: true },
    ])
    expect(BREAKPOINTS.find((bp) => bp.id === 'tablet')!.paused).toBe(true)
    expect(BREAKPOINTS.find((bp) => bp.id === 'desktop')!.paused).toBeUndefined()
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
})
