// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { elementOnlyAction } from '../../electron-renderer/features/style-panel/lib/element-only.ts';

describe('Style this element only', () => {
  test('an element with no atom class mints one', () => {
    expect(elementOnlyAction('element', ['card', 'card-title'])).toEqual({ kind: 'mint' });
  });

  test('an element that already has an atom class selects it and mints nothing', () => {
    expect(elementOnlyAction('element', ['card', 'atom-x1y2z3'])).toEqual({ kind: 'select', className: 'atom-x1y2z3' });
  });

  test('a component instance is disabled and says why', () => {
    const action = elementOnlyAction('component', []);
    expect(action.kind).toBe('disabled');
    if (action.kind === 'disabled') expect(action.reason).toMatch(/component/i);
  });
});
