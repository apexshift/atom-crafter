// @vitest-environment node
// Drag seed for a spacing side (#777) — especially when the authored value is var().

import { describe, expect, test } from 'vitest'
import { dragSeedFromSide } from '../../electron-renderer/features/style-panel/lib/spacing-drag-seed.ts'

describe('dragSeedFromSide — spacing side drag start (#777)', () => {
  test('a plain length keeps its number and unit', () => {
    expect(dragSeedFromSide('1.5rem')).toEqual({ num: 1.5, unit: 'rem' })
    expect(dragSeedFromSide('12px')).toEqual({ num: 12, unit: 'px' })
    expect(dragSeedFromSide('0.75em !important')).toEqual({ num: 0.75, unit: 'em' })
  })

  test('a var() side seeds from the variable\'s resolved length, not 0', () => {
    expect(dragSeedFromSide('var(--space-2)', { variableValue: '0.5rem' })).toEqual({
      num: 0.5,
      unit: 'rem',
    })
    expect(dragSeedFromSide('var(--gap)', { variableValue: '1em' })).toEqual({
      num: 1,
      unit: 'em',
    })
  })

  test('a var() side with only a measured px seeds in rem', () => {
    // 11.3px → rem via 16px/rem (same map the drag sensitivity uses)
    expect(dragSeedFromSide('var(--space-2)', { measuredPx: 11.3 })).toEqual({
      num: 0.71,
      unit: 'rem',
    })
  })

  test('variable length wins over measured px when both are present', () => {
    expect(
      dragSeedFromSide('var(--space-4)', { variableValue: '1rem', measuredPx: 20 }),
    ).toEqual({ num: 1, unit: 'rem' })
  })

  test('plain length ignores seed extras', () => {
    expect(dragSeedFromSide('2rem', { variableValue: '9rem', measuredPx: 99 })).toEqual({
      num: 2,
      unit: 'rem',
    })
  })

  test('with nothing resolvable, unit defaults to rem at 0 (last resort)', () => {
    expect(dragSeedFromSide('var(--unknown)')).toEqual({ num: 0, unit: 'rem' })
  })
})
