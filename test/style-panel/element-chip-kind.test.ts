// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { elementChipFor } from '../../electron-renderer/features/style-panel/lib/element-chip.ts';
import { defaultSelectorTokens, tokensToSelector } from '../../electron-renderer/features/style-panel/lib/element-tokens.ts';
import type { ClassToken } from '../../electron-renderer/features/style-panel/components/ClassPicker.tsx';

const noComponent = () => false;

describe('which element chip a node gets', () => {
  test('an element with an element class gets that class', () => {
    expect(elementChipFor({ kind: 'element', name: 'h1' }, ['card', 'ace-x1y2z3j1'], noComponent)).toEqual({ kind: 'class', className: 'ace-x1y2z3j1' });
  });

  test('a box element without one gets a pending chip, shared classes or not', () => {
    expect(elementChipFor({ kind: 'element', name: 'h1' }, [], noComponent)).toEqual({ kind: 'pending' });
    expect(elementChipFor({ kind: 'element', name: 'h1' }, ['card'], noComponent)).toEqual({ kind: 'pending' });
  });

  test('a non-box element or no node gets none', () => {
    expect(elementChipFor({ kind: 'element', name: 'meta' }, [], noComponent)).toEqual({ kind: 'none' });
    expect(elementChipFor(undefined, [], noComponent)).toEqual({ kind: 'none' });
    expect(elementChipFor(null, [], noComponent)).toEqual({ kind: 'none' });
  });

  test('a component instance is pending only when its component accepts class', () => {
    const accepts = (name: string) => name === 'Card';
    expect(elementChipFor({ kind: 'component', name: 'Card' }, [], accepts)).toEqual({ kind: 'pending' });
    expect(elementChipFor({ kind: 'component', name: 'Badge' }, [], accepts)).toEqual({ kind: 'classless-component', componentName: 'Badge' });
  });
});

describe('the default edit target', () => {
  const cls = (name: string): ClassToken => ({ name: `class:${name}`, label: name, kind: 'class' });
  const tag: ClassToken = { name: 'h1', kind: 'tag' };
  const target = (tokens: ClassToken[]) => tokensToSelector(defaultSelectorTokens(tokens), tokens);

  test('an element class wins the default over the first class', () => {
    expect(target([tag, cls('card'), cls('ace-x1y2z3j1')])).toBe('.ace-x1y2z3j1');
    expect(target([tag, cls('card'), cls('big')])).toBe('.card');
  });
});
