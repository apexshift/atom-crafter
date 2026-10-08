// @vitest-environment jsdom
// Beachhead tests for TypographySection — rendered in isolation via StylePanelContext.
// See size-section.test.tsx for the shared pattern and test/helpers/stylePanel.ts
// for the shared makeTestCtx / makeTestResolvedProp helpers.

import React, { act } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, test, expect, vi, afterEach } from 'vitest'
import { StylePanelContext } from '../src/style-panel/StylePanelContext'
import TypographySection from '../src/style-panel/TypographySection'
import { makeTestCtx, makeTestResolvedProp } from './helpers/stylePanel'

// getProjectFontFamilies calls into Webflow APIs; resolve to empty in tests.
vi.mock('../src/style-panel/lib/embed-sources', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../src/style-panel/lib/embed-sources')>()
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
})
