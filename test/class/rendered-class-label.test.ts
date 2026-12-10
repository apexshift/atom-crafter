import { describe, expect, test } from 'vitest';
import { renderedClassLabel } from '../../electron-renderer/features/style-panel/class/classNames';

const expr = {
  id: 'hero',
  name: 'div',
  props: { 'class:list': { type: 'expr' as const, value: 'cls' } },
};

describe('renderedClassLabel', () => {
  test('a plain tag with no class stays the tag', () => {
    expect(renderedClassLabel({ name: 'section' }, undefined)).toBe('section');
  });

  test('a written class stays that class when the preview does not answer', () => {
    expect(renderedClassLabel({
      name: 'div',
      props: { class: { type: 'string', value: 'card' } },
    }, undefined)).toBe('card');
  });

  test('a calculated class with no preview answer is unknown', () => {
    expect(renderedClassLabel(expr, undefined)).toBe('unknown');
    expect(renderedClassLabel(expr, [])).toBe('unknown');
  });

  test('a calculated class shows the class the preview reported', () => {
    expect(renderedClassLabel(expr, ['button_wrap'])).toBe('button_wrap');
  });
});
