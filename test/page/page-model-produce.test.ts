// @vitest-environment node
// Shared Mutative producer: next model + DEV freeze contract.

import { producePageModel } from '../../src/page/pageModelProduce';
import type { PageModel, Node } from '../../src/page/pageModel';

function element(id: string, name: string): Node {
  return { id, kind: 'element', name, props: {}, children: [] };
}

function page(nodes: Node[]): PageModel {
  return { nodes, imports: [] };
}

describe('producePageModel', () => {
  test('returns the next model from a recipe without mutating the input', () => {
    const model = page([element('h', 'h1')]);
    const next = producePageModel(model, (draft) => {
      draft.nodes[0].name = 'h2';
    });
    expect(next.nodes[0].name).toBe('h2');
    expect(model.nodes[0].name).toBe('h1');
  });

  test('throws when a produced model is mutated in place (DEV freeze)', () => {
    const model = page([element('h', 'h1')]);
    const next = producePageModel(model, (draft) => {
      draft.nodes[0].name = 'h2';
    });
    expect(() => {
      next.nodes[0].name = 'h3';
    }).toThrow();
  });
});
