// @vitest-environment node
import { describe, expect, test } from 'vitest';
import {
  PENDING_ELEMENT_TOKEN,
  chipSharedWithSelection,
  clickChip,
  defaultSelectorTokens,
  elementPresetState,
  orderedChipTexts,
  sharedClassNames,
  tokensToSelector,
} from '../../electron-renderer/features/style-panel/lib/element-tokens.ts';
import type { ClassToken } from '../../electron-renderer/features/style-panel/components/ClassPicker.tsx';
import { isElementClass } from '../../shared/elementClass.ts';

const tag = (name: string): ClassToken => ({ name: `tag:${name}`, label: name, kind: 'tag' });
const cls = (name: string): ClassToken => ({ name: `class:${name}`, label: name, kind: 'class' });

describe('the element chip', () => {
  test('the element chip is first, then shared classes, tag, attribute, and combined selectors', () => {
    const order = orderedChipTexts(
      [
        { text: 'h1' },
        { text: '.card' },
        { text: '.atom-k3m9p2' },
        { text: '[data-theme]' },
        { text: '.card.big' },
        { text: '.ace-8oo2erj1' },
        { text: 'div.card' },
      ],
      ['card', 'atom-k3m9p2', 'ace-8oo2erj1'],
    );
    expect(order).toEqual(['.ace-8oo2erj1', '.card', '.atom-k3m9p2', 'h1', '[data-theme]', '.card.big', 'div.card']);
  });

  test('an element with no element class, a shared class, or an atom- name shows a pending chip first', () => {
    const order = orderedChipTexts(
      [
        { text: '.card' },
        { text: '.atom-k3m9p2' },
        { text: 'div' },
        { text: 'element', role: 'element' },
      ],
      ['card', 'atom-k3m9p2'],
    );
    expect(order[0]).toBe('element');
    expect(order.indexOf('.card')).toBeLessThan(order.indexOf('div'));
    expect(isElementClass('atom-k3m9p2')).toBe(false);
  });

  test('a new selection starts on the element chip, including when the class is still pending', () => {
    expect(defaultSelectorTokens([tag('h1'), cls('card'), cls('ace-8oo2erj1')])).toEqual(['class:ace-8oo2erj1']);
    expect(defaultSelectorTokens([tag('div'), cls('card'), cls('atom-k3m9p2')])).toEqual([PENDING_ELEMENT_TOKEN]);
    expect(defaultSelectorTokens([tag('h1')])).toEqual([PENDING_ELEMENT_TOKEN]);
    expect(tokensToSelector([PENDING_ELEMENT_TOKEN], [tag('h1'), cls('card')])).toBe('');
    expect(tokensToSelector(['class:ace-8oo2erj1'], [tag('h1'), cls('card'), cls('ace-8oo2erj1')])).toBe('.ace-8oo2erj1');
  });

  test('a shared chip click targets it, and clicking it again returns to the element chip', () => {
    expect(clickChip({ home: 'element', clickedRole: 'class', clickedIsActive: false })).toBe('selector');
    expect(clickChip({ home: 'selector', clickedRole: 'class', clickedIsActive: true })).toBe('element');
  });

  test('clicking the active element chip opens the winning values', () => {
    expect(clickChip({ home: 'element', clickedRole: 'element', clickedIsActive: true })).toBe('winners');
    expect(clickChip({ home: 'winners', clickedRole: 'element', clickedIsActive: false })).toBe('element');
    expect(clickChip({ home: 'selector', clickedRole: 'element', clickedIsActive: false })).toBe('element');
  });

  test('shared chips keep only the classes every selected element has', () => {
    const shared = sharedClassNames([
      ['card', 'only-a', 'ace-8oo2erj1'],
      ['card', 'only-b'],
      ['card', 'only-a', 'theme'],
    ]);
    expect(shared).toEqual(['card']);
    const names = new Set(shared);
    expect(chipSharedWithSelection('.card', 'class', names)).toBe(true);
    expect(chipSharedWithSelection('.only-a', 'class', names)).toBe(false);
    expect(chipSharedWithSelection('.card.only-b', 'combined', names)).toBe(false);
    expect(chipSharedWithSelection('.ace-8oo2erj1', 'element', names)).toBe(true);
    expect(chipSharedWithSelection('h1', 'tag', names)).toBe(true);
  });

  test('a state preset on the pending element chip toggles that state and does not invent another', () => {
    expect(elementPresetState('', ':hover')).toBe(':hover');
    expect(elementPresetState(':hover', ':hover')).toBe('');
    expect(elementPresetState(':hover', ':focus')).toBe(':focus');
    expect(elementPresetState('', '::before')).toBeNull();
  });
});
