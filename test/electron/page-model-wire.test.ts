// @vitest-environment node
// isPageModel: the page:write boundary check on the model the renderer sends.

import { describe, test, expect } from 'vitest';
import { isPageModel } from '../../electron/parse/pageModelWire.ts';

const node = (over: Record<string, unknown> = {}) => ({ id: 'n1', kind: 'element', name: 'div', ...over });

describe('isPageModel', () => {
  test('accepts a model with imports and a nested node tree', () => {
    expect(
      isPageModel({
        imports: [{ name: 'Card', path: '../components/Card.astro' }],
        nodes: [node({ children: [node({ id: 'n2', kind: 'text', value: 'hi' })] }), node({ id: 'n3', children: null })],
      }),
    ).toBe(true);
  });

  test.each([
    ['not an object', null],
    ['nodes missing', { imports: [] }],
    ['imports missing', { nodes: [] }],
    ['a node without an id', { imports: [], nodes: [{ kind: 'element' }] }],
    ['an unknown node kind', { imports: [], nodes: [node({ kind: 'widget' })] }],
    ['a malformed nested child', { imports: [], nodes: [node({ children: [{ id: 'c' }] })] }],
    ['children that is not a list', { imports: [], nodes: [node({ children: 'x' })] }],
    ['an import without a path', { imports: [{ name: 'Card' }], nodes: [] }],
  ])('rejects %s', (_label, value) => {
    expect(isPageModel(value)).toBe(false);
  });
});
