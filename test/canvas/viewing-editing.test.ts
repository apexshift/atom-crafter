// Viewing · Editing chrome + paused honesty copy (#796).

import { describe, expect, test } from 'vitest'
import {
  pausedBreakpointTooltip,
  pausedEditingBanner,
  viewingEditingChrome,
} from '../../electron-renderer/app/canvas/viewingEditing.ts'
import { ALL_VIEW_MODE, CUSTOM_VIEW_MODE } from '../../electron-renderer/app/canvas/activeBreakpoint.ts'
import { bp } from '../helpers/breakpoints'

const DESKTOP = bp('desktop')
const TABLET = bp('tablet')
const PHONE = bp('mobile-portrait')

const labelFor = (id: string) =>
  ({ desktop: 'Desktop', tablet: 'Tablet', 'mobile-portrait': 'Mobile portrait' }[id] ?? id)

describe('viewingEditingChrome (#796)', () => {
  test('All view always names the editing (base) breakpoint', () => {
    expect(viewingEditingChrome({
      active: ALL_VIEW_MODE,
      highlighted: ALL_VIEW_MODE,
      editingId: DESKTOP,
      labelFor,
    })).toEqual({
      text: 'Viewing All · Editing Desktop',
      kind: 'view-mode',
    })
  })

  test('custom view names viewing vs editing base', () => {
    expect(viewingEditingChrome({
      active: CUSTOM_VIEW_MODE,
      highlighted: TABLET,
      editingId: DESKTOP,
      labelFor,
    })).toEqual({
      text: 'Viewing Tablet · Editing Desktop',
      kind: 'view-mode',
    })
  })

  test('no chrome when highlight matches the editing breakpoint', () => {
    expect(viewingEditingChrome({
      active: TABLET,
      highlighted: TABLET,
      editingId: TABLET,
      labelFor,
    })).toBeNull()
  })

  test('squeeze/drag divergence: Viewing phone · Editing tablet', () => {
    expect(viewingEditingChrome({
      active: TABLET,
      highlighted: PHONE,
      editingId: TABLET,
      labelFor,
    })).toEqual({
      text: 'Viewing Mobile portrait · Editing Tablet',
      kind: 'divergence',
    })
  })
})

describe('paused honesty copy (#796)', () => {
  test('canvas tooltip and panel banner mention unpause in Manage breakpoints', () => {
    expect(pausedBreakpointTooltip('Tablet')).toMatch(/paused/i)
    expect(pausedBreakpointTooltip('Tablet')).toMatch(/Manage breakpoints/)
    expect(pausedEditingBanner('Tablet')).toMatch(/not applied/)
    expect(pausedEditingBanner('Tablet')).toMatch(/Manage breakpoints/)
  })
})
