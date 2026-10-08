// @vitest-environment jsdom
// Beachhead tests for LayoutSection — rendered with explicit props (no context needed:
// LayoutSection owns its own prop interface rather than reading StylePanelContext).
// See size-section.test.tsx for the shared context-provider pattern.

import React, { act } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, test, expect, vi, afterEach } from 'vitest'
import LayoutSection from '../src/style-panel/LayoutSection'
import type { ParsedRule, ParsedDeclaration } from '../src/style-panel/lib/types'

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeRule(props: Record<string, string> = {}): ParsedRule {
  const declarations: ParsedDeclaration[] = Object.entries(props).map(([prop, value], i) => ({
    declId: `d${i}`,
    prop,
    value,
    important: false,
    node: null!,
  }))
  return {
    ruleId: 'r1',
    order: 0,
    embedKey: '',
    embedLabel: '',
    fromComponent: false,
    componentName: null,
    regionIndex: 0,
    node: null!,
    selectorText: '.test',
    atContext: [],
    selectors: [],
    declarations,
  }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('LayoutSection', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('renders the Display control', async () => {
    const onSetProp = vi.fn()
    await act(async () => {
      render(
        <LayoutSection
          rule={makeRule()}
          busy={false}
          onSetProp={onSetProp}
          onClearProp={vi.fn()}
          onLiveSetProp={vi.fn()}
        />,
      )
    })
    expect(screen.getByText('Display')).toBeTruthy()
  })

  test('clicking a display option fires onSetProp with display value', async () => {
    const onSetProp = vi.fn()
    await act(async () => {
      render(
        <LayoutSection
          rule={makeRule()}
          busy={false}
          onSetProp={onSetProp}
          onClearProp={vi.fn()}
          onLiveSetProp={vi.fn()}
        />,
      )
    })
    const flexBtn = screen.getByRole('radio', { name: 'Flex' })
    await act(async () => { fireEvent.click(flexBtn) })
    expect(onSetProp).toHaveBeenCalledWith('display', 'flex', false)
  })

  test('flex controls appear when display is flex', async () => {
    await act(async () => {
      render(
        <LayoutSection
          rule={makeRule({ display: 'flex' })}
          busy={false}
          onSetProp={vi.fn()}
          onClearProp={vi.fn()}
          onLiveSetProp={vi.fn()}
        />,
      )
    })
    // Flex-specific controls should be visible
    expect(screen.getByText('Direction')).toBeTruthy()
    expect(screen.getByText('Wrap')).toBeTruthy()
  })

  test('flex controls are absent when display is block', async () => {
    await act(async () => {
      render(
        <LayoutSection
          rule={makeRule({ display: 'block' })}
          busy={false}
          onSetProp={vi.fn()}
          onClearProp={vi.fn()}
          onLiveSetProp={vi.fn()}
        />,
      )
    })
    expect(screen.queryByText('Direction')).toBeNull()
  })
})
