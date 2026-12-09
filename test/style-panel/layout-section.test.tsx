// @vitest-environment jsdom
// Beachhead tests for LayoutSection — rendered via StylePanelContext.Provider.
// See size-section.test.tsx for the shared context-provider pattern.

import React, { act } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, test, expect, vi, afterEach } from 'vitest'
import { StylePanelContext } from '../../electron-renderer/features/style-panel/StylePanelContext'
import LayoutSection from '../../electron-renderer/features/style-panel/LayoutSection'
import { makeTestCtx, makeTestResolvedProp } from '../helpers/stylePanel'

describe('LayoutSection', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('renders the Display control', async () => {
    const ctx = makeTestCtx()
    await act(async () => {
      render(
        <StylePanelContext.Provider value={ctx}>
          <LayoutSection />
        </StylePanelContext.Provider>,
      )
    })
    expect(screen.getByText('Display')).toBeTruthy()
  })

  test('clicking a display option fires setProp with display value', async () => {
    const setProp = vi.fn()
    const ctx = makeTestCtx({ setProp })
    await act(async () => {
      render(
        <StylePanelContext.Provider value={ctx}>
          <LayoutSection />
        </StylePanelContext.Provider>,
      )
    })
    const flexBtn = screen.getByRole('radio', { name: 'Flex' })
    await act(async () => { fireEvent.click(flexBtn) })
    expect(setProp).toHaveBeenCalledWith('display', 'flex', false)
  })

  test('flex controls appear when display is flex', async () => {
    const ctx = makeTestCtx({
      read: (prop: string) => prop === 'display' ? makeTestResolvedProp('display', 'flex') : undefined,
    })
    await act(async () => {
      render(
        <StylePanelContext.Provider value={ctx}>
          <LayoutSection />
        </StylePanelContext.Provider>,
      )
    })
    expect(screen.getByText('Direction')).toBeTruthy()
    expect(screen.getAllByText('Wrap').length).toBeGreaterThan(0)
  })

  test('flex controls are absent when display is block', async () => {
    const ctx = makeTestCtx({
      read: (prop: string) => prop === 'display' ? makeTestResolvedProp('display', 'block') : undefined,
    })
    await act(async () => {
      render(
        <StylePanelContext.Provider value={ctx}>
          <LayoutSection />
        </StylePanelContext.Provider>,
      )
    })
    expect(screen.queryByText('Direction')).toBeNull()
  })
})
