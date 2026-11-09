// The canvas's active breakpoint: a project breakpoint id or a breakpoint
// view-mode, and the one rule that maps it to the breakpoint editing writes to.
import { afterEach, describe, expect, test } from 'vitest'
import {
  ALL_VIEW_MODE,
  CUSTOM_VIEW_MODE,
  editingBreakpointFor,
  isViewMode,
  type ActiveBreakpoint,
  type ProjectBreakpointId,
} from '../src/canvas/activeBreakpoint'
import { getEditingBreakpoint } from '../src/style-panel/lib/embed-sources'
import { setBreakpoints } from '../src/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS } from '../shared/breakpoints'
import { fakeHostReader } from './helpers/fakeHostReader'
import { bp } from './helpers/breakpoints'

// A project whose base is not named "desktop" — any breakpoint can be base.
const WIDE_BASE = [
  { id: bp('wide'), label: 'Wide', maxWidth: null, base: true },
  { id: bp('narrow'), label: 'Narrow', maxWidth: 600 },
]

afterEach(() => setBreakpoints(DEFAULT_BREAKPOINTS))

describe('isViewMode', () => {
  test('the All and custom-width views are view-modes', () => {
    expect(isViewMode(ALL_VIEW_MODE)).toBe(true)
    expect(isViewMode(CUSTOM_VIEW_MODE)).toBe(true)
  })

  test('a project breakpoint id is not', () => {
    expect(isViewMode(bp('tablet'))).toBe(false)
    expect(isViewMode(bp('wide'))).toBe(false)
  })
})

describe('ActiveBreakpoint is closed', () => {
  // Checked by `pnpm typecheck`: each annotation is `true` if the left type is
  // assignable to the right, so `= false` only compiles while it is not.
  type Assignable<From, To> = [From] extends [To] ? true : false

  test('an arbitrary string (a view-mode typo) is not an ActiveBreakpoint', () => {
    const typo: Assignable<'canvs', ActiveBreakpoint> = false
    const anyString: Assignable<string, ActiveBreakpoint> = false
    expect([typo, anyString]).toEqual([false, false])
  })

  test('a view-mode is not a project breakpoint id', () => {
    const all: Assignable<typeof ALL_VIEW_MODE, ProjectBreakpointId> = false
    const custom: Assignable<typeof CUSTOM_VIEW_MODE, ProjectBreakpointId> = false
    expect([all, custom]).toEqual([false, false])
  })
})

describe('editingBreakpointFor', () => {
  test('a project breakpoint is edited at itself', () => {
    expect(editingBreakpointFor(bp('narrow'), bp('wide'))).toBe('narrow')
  })

  test('a view-mode falls back to the base breakpoint', () => {
    expect(editingBreakpointFor(ALL_VIEW_MODE, bp('wide'))).toBe('wide')
    expect(editingBreakpointFor(CUSTOM_VIEW_MODE, bp('wide'))).toBe('wide')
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
    expect(await getEditingBreakpoint(fakeHostReader({ activeBreakpoint: bp('narrow') }))).toBe('narrow')
  })
})
