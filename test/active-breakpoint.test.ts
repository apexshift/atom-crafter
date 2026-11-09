// The canvas's active breakpoint: a project breakpoint id or a breakpoint
// view-mode, and the one rule that maps it to the breakpoint editing writes to.
import { afterEach, describe, expect, test } from 'vitest'
import {
  ALL_VIEW_MODE,
  CUSTOM_VIEW_MODE,
  editingBreakpointFor,
  isViewMode,
} from '../src/canvas/activeBreakpoint'
import { getEditingBreakpoint } from '../src/style-panel/lib/embed-sources'
import { setBreakpoints } from '../src/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS } from '../shared/breakpoints'
import { fakeHostReader } from './helpers/fakeHostReader'

// A project whose base is not named "desktop" — any breakpoint can be base.
const WIDE_BASE = [
  { id: 'wide', label: 'Wide', maxWidth: null, base: true },
  { id: 'narrow', label: 'Narrow', maxWidth: 600 },
]

afterEach(() => setBreakpoints(DEFAULT_BREAKPOINTS))

describe('isViewMode', () => {
  test('the All and custom-width views are view-modes', () => {
    expect(isViewMode(ALL_VIEW_MODE)).toBe(true)
    expect(isViewMode(CUSTOM_VIEW_MODE)).toBe(true)
  })

  test('a project breakpoint id is not', () => {
    expect(isViewMode('tablet')).toBe(false)
    expect(isViewMode('wide')).toBe(false)
  })
})

describe('editingBreakpointFor', () => {
  test('a project breakpoint is edited at itself', () => {
    expect(editingBreakpointFor('narrow', 'wide')).toBe('narrow')
  })

  test('a view-mode falls back to the base breakpoint', () => {
    expect(editingBreakpointFor(ALL_VIEW_MODE, 'wide')).toBe('wide')
    expect(editingBreakpointFor(CUSTOM_VIEW_MODE, 'wide')).toBe('wide')
  })
})

describe('getEditingBreakpoint (style panel)', () => {
  test('a view-mode resolves to the project base, not "desktop"', async () => {
    setBreakpoints(WIDE_BASE)
    expect(await getEditingBreakpoint(fakeHostReader({ activeBreakpoint: ALL_VIEW_MODE }))).toBe('wide')
    expect(await getEditingBreakpoint(fakeHostReader({ activeBreakpoint: CUSTOM_VIEW_MODE }))).toBe('wide')
  })

  test('a project breakpoint resolves to itself', async () => {
    setBreakpoints(WIDE_BASE)
    expect(await getEditingBreakpoint(fakeHostReader({ activeBreakpoint: 'narrow' }))).toBe('narrow')
  })
})
