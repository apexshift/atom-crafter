// @vitest-environment jsdom
// Beachhead tests for SizeSection — rendered in isolation via StylePanelContext.
// Pattern for all future section tests: wrap in StylePanelContext.Provider with
// makeTestCtx (from test/helpers/stylePanel.ts), assert key values display,
// assert at least one user interaction fires the expected store mutation.

import React, { act } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, test, expect, vi, afterEach } from 'vitest'
import { StylePanelContext } from '../../electron-renderer/features/style-panel/StylePanelContext'
import SizeSection from '../../electron-renderer/features/style-panel/SizeSection'
import { makeTestCtx, makeTestResolvedProp } from '../helpers/stylePanel'

describe('SizeSection', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('renders width and height inputs', async () => {
    const ctx = makeTestCtx()
    const { container } = render(
      <StylePanelContext.Provider value={ctx}>
        <SizeSection />
      </StylePanelContext.Provider>,
    )
    expect(container.querySelector('[data-prop="width"]')).not.toBeNull()
    expect(container.querySelector('[data-prop="height"]')).not.toBeNull()
  })

  test('displays an existing width value from context', async () => {
    const ctx = makeTestCtx({
      read: (prop: string) => prop === 'width' ? makeTestResolvedProp('width', '200px') : undefined,
    })
    const { container } = render(
      <StylePanelContext.Provider value={ctx}>
        <SizeSection />
      </StylePanelContext.Provider>,
    )
    const input = container.querySelector<HTMLInputElement>('[data-prop="width"]')!
    expect(input.value).toBe('200px')
  })

  test('blurring the width input with a value calls setProp', async () => {
    const setProp = vi.fn()
    const ctx = makeTestCtx({ setProp })
    const { container } = render(
      <StylePanelContext.Provider value={ctx}>
        <SizeSection />
      </StylePanelContext.Provider>,
    )
    const input = container.querySelector<HTMLInputElement>('[data-prop="width"]')!
    await act(async () => {
      fireEvent.change(input, { target: { value: '100px' } })
      fireEvent.blur(input)
    })
    expect(setProp).toHaveBeenCalledWith('width', '100px', false)
  })

  test('overflow segmented control is rendered', () => {
    const ctx = makeTestCtx()
    render(
      <StylePanelContext.Provider value={ctx}>
        <SizeSection />
      </StylePanelContext.Provider>,
    )
    expect(screen.getByText('Overflow')).toBeTruthy()
  })
})
