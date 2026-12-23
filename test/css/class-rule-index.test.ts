// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { classRuleIndexFromCss, mergeClassRuleIndexes } from '../../engine/css/classRuleIndex.ts';

describe('classRuleIndexFromCss', () => {
  test('counts class rules at any breakpoint or state and ignores tag rules', () => {
    const index = classRuleIndexFromCss(`
h1 { color: navy; }
.hero { color: red; font-size: 2rem; }
.hero:hover { color: blue; }
@media (max-width: 40rem) {
  .hero { margin: 1rem; }
}
@media (atomcrafter-paused: tablet) {
  .card { gap: 8px; }
}
div.only-shared { display: grid; }
    `);
    expect(index.has('h1')).toBe(false);
    expect(index.get('hero')).toEqual({
      propertyCount: 4,
      breakpoints: ['(max-width: 40rem)'],
      states: [':hover'],
    });
    expect(index.get('card')).toEqual({
      propertyCount: 1,
      breakpoints: ['tablet'],
      states: [],
    });
    expect(index.get('only-shared')?.propertyCount).toBe(1);
  });

  test('nested states count on the parent class', () => {
    const index = classRuleIndexFromCss('.hero { color: red; &:hover { color: blue; } }');
    expect(index.get('hero')).toEqual({
      propertyCount: 2,
      breakpoints: [],
      states: [':hover'],
    });
  });

  test('mergeClassRuleIndexes unions two sheets', () => {
    const merged = mergeClassRuleIndexes([
      classRuleIndexFromCss('.hero { color: red; }'),
      classRuleIndexFromCss('@media (min-width: 40rem) { .hero { margin: 1rem; } }'),
    ]);
    expect(merged.get('hero')).toEqual({
      propertyCount: 2,
      breakpoints: ['(min-width: 40rem)'],
      states: [],
    });
  });
});
