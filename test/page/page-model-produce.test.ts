// @vitest-environment node
// Shared Mutative producer: next model + DEV freeze contract.

import { producePageModel } from '../../electron-renderer/page/pageModelProduce';
import type { PageModel, Node } from '../../electron-renderer/page/pageModel';
import { nameOf } from '../../electron-renderer/page/node';
import { kindOf } from '../helpers/nodes';
import { page } from '../helpers/pageModel.ts';

function element(id: string, name: string): Node {
  return { id, kind: 'element', name, props: {}, children: [] };
}

describe('producePageModel', () => {
  test('returns the next model from a recipe without mutating the input', () => {
    const model = page([element('h', 'h1')]);
    const next = producePageModel(model, (draft) => {
      const h = draft.nodes[0];
      if (h.kind === 'element') h.name = 'h2';
    });
    expect(nameOf(next.nodes[0])).toBe('h2');
    expect(nameOf(model.nodes[0])).toBe('h1');
  });

  test('throws when a produced model is mutated in place (DEV freeze)', () => {
    const model = page([element('h', 'h1')]);
    const next = producePageModel(model, (draft) => {
      const h = draft.nodes[0];
      if (h.kind === 'element') h.name = 'h2';
    });
    const h = kindOf(next.nodes[0], 'element');
    expect(() => {
      h.name = 'h3';
    }).toThrow();
  });
});
