// @vitest-environment jsdom
// Beachhead tests for TypographySection — rendered in isolation via StylePanelContext.
// See size-section.test.tsx for the shared pattern and test/helpers/stylePanel.ts
// for the shared makeTestCtx / makeTestResolvedProp helpers.

import React, { act } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, test, expect, vi, afterEach } from 'vitest'
import { StylePanelContext } from '../../electron-renderer/features/style-panel/StylePanelContext'
import TypographySection from '../../electron-renderer/features/style-panel/TypographySection'
import { makeTestCtx, makeTestResolvedProp } from '../helpers/stylePanel'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore'

// getProjectFontFamilies calls into Webflow APIs; resolve to empty in tests.
vi.mock('../../electron-renderer/features/style-panel/lib/embed-sources', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../electron-renderer/features/style-panel/lib/embed-sources')>()
  return { ...mod, getProjectFontFamilies: vi.fn().mockResolvedValue([]) }
})

describe('TypographySection', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('renders font-size and line-height inputs', () => {
    const { container } = render(
      <StylePanelContext.Provider value={makeTestCtx()}>
        <TypographySection />
      </StylePanelContext.Provider>,
    )
    expect(container.querySelector('[data-prop="font-size"]')).not.toBeNull()
    expect(container.querySelector('[data-prop="line-height"]')).not.toBeNull()
  })

  test('displays an existing font-size value from context', () => {
    const ctx = makeTestCtx({
      read: (prop: string) => prop === 'font-size' ? makeTestResolvedProp('font-size', '1.5rem') : undefined,
    })
    const { container } = render(
      <StylePanelContext.Provider value={ctx}>
        <TypographySection />
      </StylePanelContext.Provider>,
    )
    const input = container.querySelector<HTMLInputElement>('[data-prop="font-size"]')!
    expect(input.value).toBe('1.5rem')
  })

  test('blurring the font-size input with a value calls setProp', async () => {
    const setProp = vi.fn()
    const { container } = render(
      <StylePanelContext.Provider value={makeTestCtx({ setProp })}>
        <TypographySection />
      </StylePanelContext.Provider>,
    )
    const input = container.querySelector<HTMLInputElement>('[data-prop="font-size"]')!
    await act(async () => {
      fireEvent.change(input, { target: { value: '1rem' } })
      fireEvent.blur(input)
    })
    expect(setProp).toHaveBeenCalledWith('font-size', '1rem', false)
  })

  test('text-align segmented control is rendered', () => {
    const { container } = render(
      <StylePanelContext.Provider value={makeTestCtx()}>
        <TypographySection />
      </StylePanelContext.Provider>,
    )
    expect(container.querySelector('[aria-label="Text align"]')).not.toBeNull()
  })

  // #754: the Decor bar is the shared field-variant SegmentedControl.
  describe('Decor bar', () => {
    const decorBar = (container: HTMLElement) => container.querySelector<HTMLElement>('[aria-label="Text decoration"]')!

    test('clicking the segment shown for a decoration set on another selector writes it to the picked one', async () => {
      const setProp = vi.fn()
      const inherited = { ...makeTestResolvedProp('text-decoration', 'underline'), source: 'other' as const }
      const ctx = makeTestCtx({ setProp, read: (prop: string) => (prop === 'text-decoration' ? inherited : undefined) })
      const { container } = render(
        <StylePanelContext.Provider value={ctx}>
          <TypographySection />
        </StylePanelContext.Provider>,
      )
      const underline = decorBar(container).querySelector<HTMLButtonElement>('[aria-label="Underline"]')!
      expect(underline.getAttribute('aria-checked')).toBe('true')
      await act(async () => { underline.click() })
      expect(setProp).toHaveBeenCalledWith('text-decoration', 'underline', false)
    })

    test('a value that is not a decoration (unset) shows in the custom field', () => {
      const ctx = makeTestCtx({
        read: (prop: string) => (prop === 'text-decoration' ? makeTestResolvedProp('text-decoration', 'unset') : undefined),
      })
      const { container } = render(
        <StylePanelContext.Provider value={ctx}>
          <TypographySection />
        </StylePanelContext.Provider>,
      )
      const input = decorBar(container).querySelector<HTMLInputElement>('.u-segmented-input')
      expect(input?.value).toBe('unset')
    })
  })

  test('the Color row jumps to this element when its class wins a state', async () => {
    act(() => { useStyleStore.setState({ renderedClasses: ['ace-8oo2erj1'] }) })
    const onSelectSelector = vi.fn()
    const color = makeTestResolvedProp('color', 'blue')
    color.overridden = true
    color.winner = { ...color.winner, selectorText: '.ace-8oo2erj1', value: 'red' }
    render(
      <StylePanelContext.Provider value={makeTestCtx({
        activeSelector: '.card:hover',
        onSelectSelector,
        read: (prop: string) => (prop === 'color' ? color : undefined),
      })}>
        <TypographySection />
      </StylePanelContext.Provider>,
    )
    const button = screen.getByRole('button', { name: 'Overridden by this element' })
    await act(async () => { button.click() })
    expect(onSelectSelector).toHaveBeenCalledWith('.ace-8oo2erj1:hover', 'color')
    act(() => { useStyleStore.setState({ renderedClasses: [] }) })
  })
})
