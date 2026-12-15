// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { elementOnlyAction, mintsOnFirstEdit } from '../../electron-renderer/features/style-panel/lib/element-only.ts';
import { defaultSelectorTokens, tokensToSelector } from '../../electron-renderer/features/style-panel/lib/element-tokens.ts';
import type { ClassToken } from '../../electron-renderer/features/style-panel/components/ClassPicker.tsx';

describe('Style this element only', () => {
  test('an element with no element class mints one', () => {
    expect(elementOnlyAction('element', ['card', 'card-title'])).toEqual({ kind: 'mint' });
    expect(elementOnlyAction('element', ['atom-x1y2z3'])).toEqual({ kind: 'mint' });
  });

  test('an element that already has an element class selects it and mints nothing', () => {
    const action = elementOnlyAction('element', ['card', 'ace-8oo2erj1']);
    expect(action.kind).toBe('select');
    if (action.kind === 'select') expect(action.className).toBe('ace-8oo2erj1');
  });

  test('a component instance is disabled and says why', () => {
    const action = elementOnlyAction('component', []);
    expect(action.kind).toBe('disabled');
    if (action.kind === 'disabled') expect(action.reason).toMatch(/component/i);
  });
});

describe('the default edit target', () => {
  const cls = (name: string): ClassToken => ({ name: `class:${name}`, label: name, kind: 'class' });
  const tag: ClassToken = { name: 'h1', kind: 'tag' };
  const target = (tokens: ClassToken[]) => tokensToSelector(defaultSelectorTokens(tokens), tokens);

  test('a plain element with no class gets an element class on its first edit', () => {
    expect(mintsOnFirstEdit('element', [])).toBe(true);
  });

  test('an element with any class is styled through a class, not a new one', () => {
    expect(mintsOnFirstEdit('element', ['card'])).toBe(false);
  });

  test('a component instance or an unknown node never mints', () => {
    expect(mintsOnFirstEdit('component', [])).toBe(false);
    expect(mintsOnFirstEdit(undefined, [])).toBe(false);
  });

  test('an element class wins the default over the first class', () => {
    expect(target([tag, cls('card'), cls('ace-8oo2erj1')])).toBe('.ace-8oo2erj1');
    expect(target([tag, cls('card'), cls('atom-x1y2z3')])).toBe('.card');
    expect(target([tag, cls('card'), cls('big')])).toBe('.card');
  });
});
