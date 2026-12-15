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
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore'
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

  test('the Width row jumps to this element when its class wins a state', async () => {
    act(() => { useStyleStore.setState({ renderedClasses: ['ace-8oo2erj1'] }) })
    const onSelectSelector = vi.fn()
    const width = makeTestResolvedProp('width', '200px')
    width.overridden = true
    width.winner = { ...width.winner, selectorText: '.ace-8oo2erj1', value: '80px' }
    render(
      <StylePanelContext.Provider value={makeTestCtx({
        activeSelector: '.card:hover',
        onSelectSelector,
        read: (prop: string) => (prop === 'width' ? width : undefined),
      })}>
        <SizeSection />
      </StylePanelContext.Provider>,
    )
    const button = screen.getByRole('button', { name: 'Overridden by this element' })
    await act(async () => { button.click() })
    expect(onSelectSelector).toHaveBeenCalledWith('.ace-8oo2erj1:hover', 'width')
    act(() => { useStyleStore.setState({ renderedClasses: [] }) })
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
