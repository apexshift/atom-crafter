import { describe, expect, test } from 'vitest'
import {
  axisMigration,
  inferSpacingAxisMode,
  inferSpacingLinkMode,
  linkedSides,
  planLinkedWrite,
  spacingProp,
  spacingSideLabel,
} from '../../electron-renderer/features/style-panel/lib/spacing-link'

describe('spacing-link', () => {
  test('linkedSides expands by mode', () => {
    expect(linkedSides('top', 'none')).toEqual(['top'])
    expect(linkedSides('top', 'opposite')).toEqual(['top', 'bottom'])
    expect(linkedSides('left', 'opposite')).toEqual(['left', 'right'])
    expect(linkedSides('right', 'all')).toEqual(['top', 'right', 'bottom', 'left'])
  })

  test('inferSpacingLinkMode reads equal authored values', () => {
    expect(inferSpacingLinkMode({ top: '', right: '', bottom: '', left: '' })).toBe('none')
    expect(inferSpacingLinkMode({ top: '1rem', right: '1rem', bottom: '1rem', left: '1rem' })).toBe('all')
    expect(inferSpacingLinkMode({ top: '8px', right: '0', bottom: '8px', left: '0' })).toBe('opposite')
    expect(inferSpacingLinkMode({ top: '8px', right: '4px', bottom: '8px', left: '2px' })).toBe('none')
  })

  test('spacingProp maps physical and logical longhands', () => {
    expect(spacingProp('padding', 'left', 'physical')).toBe('padding-left')
    expect(spacingProp('padding', 'left', 'logical')).toBe('padding-inline-start')
    expect(spacingProp('margin', 'top', 'logical')).toBe('margin-block-start')
    expect(spacingProp('margin', 'right', 'logical')).toBe('margin-inline-end')
    expect(spacingSideLabel('top', 'logical')).toBe('Block start')
  })

  test('inferSpacingAxisMode prefers logical only when physical is empty', () => {
    const empty = { top: '', right: '', bottom: '', left: '' }
    expect(inferSpacingAxisMode(empty, empty)).toBe('physical')
    expect(inferSpacingAxisMode(empty, { ...empty, top: '1rem' })).toBe('logical')
    expect(inferSpacingAxisMode({ ...empty, left: '8px' }, { ...empty, top: '1rem' })).toBe('physical')
  })

  test('axisMigration copies values and clears pair/box shorthands too', () => {
    const sides = {
      top: { value: '1rem', important: false },
      right: { value: '', important: false },
      bottom: { value: '1rem', important: true },
      left: { value: '8px', important: false },
    }
    const migrated = axisMigration('padding', 'logical', 'physical', sides)
    expect(migrated.set).toEqual([
      { prop: 'padding-top', value: '1rem', important: false },
      { prop: 'padding-bottom', value: '1rem', important: true },
      { prop: 'padding-left', value: '8px', important: false },
    ])
    // Must drop `padding-inline` / `padding-block`, not only the longhands —
    // opposite-link writes the pair shorthand.
    expect(migrated.clear).toEqual(expect.arrayContaining([
      'padding',
      'padding-block',
      'padding-inline',
      'padding-block-start',
      'padding-inline-end',
      'padding-block-end',
      'padding-inline-start',
      'padding-right',
    ]))
    expect(migrated.clear).not.toContain('padding-top')
    expect(migrated.clear).not.toContain('padding-bottom')
    expect(migrated.clear).not.toContain('padding-left')
  })

  test('planLinkedWrite emits optimised shorthands', () => {
    const empty = {
      top: { value: '', important: false },
      right: { value: '', important: false },
      bottom: { value: '', important: false },
      left: { value: '', important: false },
    }
    expect(planLinkedWrite('padding', 'logical', 'opposite', 'left', '1rem', false, empty)).toEqual({
      set: [{ prop: 'padding-inline', value: '1rem', important: false }],
      clear: ['padding', 'padding-inline-start', 'padding-inline-end', 'padding-left', 'padding-right'],
    })
    expect(planLinkedWrite('padding', 'physical', 'opposite', 'left', '1rem', false, empty)).toEqual({
      set: [{ prop: 'padding', value: '0 1rem', important: false }],
      clear: [
        'padding-block', 'padding-inline',
        'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'padding-block-start', 'padding-inline-end', 'padding-block-end', 'padding-inline-start',
      ],
    })
    expect(planLinkedWrite('margin', 'physical', 'all', 'top', '2rem', false, empty)).toEqual({
      set: [{ prop: 'margin', value: '2rem', important: false }],
      clear: [
        'margin-block', 'margin-inline',
        'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
        'margin-block-start', 'margin-inline-end', 'margin-block-end', 'margin-inline-start',
      ],
    })
  })
})
