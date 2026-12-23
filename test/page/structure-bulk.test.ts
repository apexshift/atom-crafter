// @vitest-environment node
import { describe, expect, test, vi } from 'vitest';
import { childrenOf, propsOf, type Node } from '../../engine/page/node.ts';
import { removeNodes, setNodesHidden, type PageModel } from '../../engine/page/pageModel.ts';
import {
  duplicateNodes,
  idsForSelection,
  STRUCTURE_BULK_REASONS,
  uncoveredNodeIds,
} from '../../engine/page/structureBulk.ts';
import { structureMoveMany, STRUCTURE_MOVE_REASONS } from '../../engine/page/structureMove.ts';
import { wrapInDiv, STRUCTURE_WRAP_REASONS } from '../../engine/page/structureWrap.ts';
import { isElementClass } from '../../shared/elementClass.ts';
import { page } from '../helpers/pageModel.ts';
import {
  copyNodes,
  duplicateNodes as duplicateNodesUseCase,
} from '../../electron-renderer/features/pages/use-cases/structureBulkEdits.ts';
import type { MutationOpts, MutationResult } from '../../electron-renderer/features/pages/usePageModel.ts';
import type { SheetText } from '../../electron-renderer/features/pages/use-cases/elementClassSheets.ts';
import type { UndoCommand } from '../../engine/page/history.ts';

const str = (value: string) => ({ type: 'string' as const, value });

function el(id: string, name: string, children: Node[] = [], className?: string): Node {
  return {
    id,
    kind: 'element',
    name,
    props: className ? { class: str(className) } : {},
    children,
  };
}

function classOf(node: Node | undefined): string {
  const prop = node ? propsOf(node)?.['class'] : undefined;
  return prop?.type === 'string' ? prop.value : '';
}

function idsOf(nodes: readonly Node[] | null | undefined): string[] {
  return (nodes ?? []).map((node) => node.id);
}

describe('uncoveredNodeIds', () => {
  test('skips a selected child of a selected parent', () => {
    const model = page([el('body', 'body', [el('p', 'p', [el('s', 'span')])])]);
    expect(uncoveredNodeIds(model, ['body', 'p', 's'])).toEqual(['body']);
    expect(uncoveredNodeIds(model, ['p', 's'])).toEqual(['p']);
  });
});

describe('idsForSelection', () => {
  test('uses the whole selection when the row is in it', () => {
    expect(idsForSelection(['a', 'b'], 'b')).toEqual(['a', 'b']);
    expect(idsForSelection(['a'], 'b')).toEqual(['b']);
    expect(idsForSelection(['frontmatter'], 'h')).toEqual(['h']);
  });
});

describe('duplicateNodes', () => {
  test('one call copies every uncovered node and mints a fresh element class', () => {
    const model = page([
      el('a', 'p', [], 'ace-8oo2erj1'),
      el('b', 'span', [], 'ace-k1tt3nc8'),
    ]);
    const sheets = [{ path: 'src/styles/elements.css', css: '.ace-8oo2erj1 { color: red; }\n.ace-k1tt3nc8 { color: blue; }' }];
    const result = duplicateNodes({ model, stylesheets: sheets, nodeIds: ['a', 'b'] });
    expect(result.nodeIds).toHaveLength(2);
    expect(idsOf(result.model.nodes)).toHaveLength(4);
    const copiedA = classOf(result.model.nodes[1]);
    const copiedB = classOf(result.model.nodes[3]);
    expect(isElementClass(copiedA)).toBe(true);
    expect(isElementClass(copiedB)).toBe(true);
    expect(copiedA).not.toBe('ace-8oo2erj1');
    expect(copiedB).not.toBe('ace-k1tt3nc8');
    expect(copiedA).not.toBe(copiedB);
    expect(classOf(result.model.nodes[0])).toBe('ace-8oo2erj1');
    expect(classOf(result.model.nodes[2])).toBe('ace-k1tt3nc8');
    expect(result.stylesheets[0]?.css).toContain(`.${copiedA} { color: red; }`);
    expect(result.stylesheets[0]?.css).toContain(`.${copiedB} { color: blue; }`);
  });

  test('a selected parent is not duplicated with its selected child', () => {
    const child = el('s', 'span', [], 'hero');
    const model = page([el('p', 'p', [child], 'card')]);
    const result = duplicateNodes({ model, nodeIds: ['p', 's'] });
    expect(result.nodeIds).toHaveLength(1);
    expect(idsOf(result.model.nodes)).toHaveLength(2);
  });
});

describe('structureMoveMany', () => {
  test('sibling ids move as one group', () => {
    const model = page([el('body', 'body', [el('a', 'p'), el('b', 'p'), el('c', 'p')])]);
    const up = structureMoveMany(model, ['b', 'c'], 'up', []);
    expect(idsOf(childrenOf(up.model.nodes[0]))).toEqual(['b', 'c', 'a']);
    expect(up.model).not.toBe(model);
    const down = structureMoveMany(model, ['a', 'b'], 'down', []);
    expect(idsOf(childrenOf(down.model.nodes[0]))).toEqual(['c', 'a', 'b']);
  });

  test('non-siblings are refused with the shared-parent reason', () => {
    const nested = el('inner', 'span');
    const model = page([el('body', 'body', [el('h', 'h1', [nested]), el('p', 'p')])]);
    const result = structureMoveMany(model, ['h', 'inner'], 'up', []);
    expect(result.model).toBe(model);
    expect(result.toast).toEqual({ msg: STRUCTURE_MOVE_REASONS.notSiblings, kind: 'info' });
  });
});

describe('wrap of several siblings', () => {
  test('puts siblings in one wrapper and names that wrapper', () => {
    const model = page([el('body', 'body', [el('a', 'p'), el('b', 'span'), el('c', 'p')])]);
    const result = wrapInDiv({ model, nodeIds: ['a', 'b'], id: 'wrap', insertables: [] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mutation.nodeId).toBe('wrap');
    expect(idsOf(childrenOf(result.mutation.model.nodes[0]))).toEqual(['wrap', 'c']);
    expect(idsOf(childrenOf(find(result.mutation.model, 'wrap')))).toEqual(['a', 'b']);
  });

  test('stays refused when they do not share a parent', () => {
    const nested = el('inner', 'span');
    const model = page([el('body', 'body', [el('h', 'h1', [nested]), el('p', 'p')])]);
    expect(wrapInDiv({ model, nodeIds: ['h', 'inner'], id: 'wrap', insertables: [] })).toEqual({
      ok: false,
      reason: STRUCTURE_WRAP_REASONS.notSiblings,
    });
  });
});

function find(model: PageModel, id: string): Node | undefined {
  const walk = (nodes: readonly Node[]): Node | undefined => {
    for (const node of nodes) {
      if (node.id === id) return node;
      const kids = childrenOf(node);
      if (kids) {
        const found = walk(kids);
        if (found) return found;
      }
    }
    return undefined;
  };
  return walk(model.nodes);
}

describe('copyNodes and cut', () => {
  test('copy stores every uncovered node', () => {
    const model = page([el('a', 'p'), el('b', 'span')]);
    const setClipboard = vi.fn();
    copyNodes(
      { setClipboard, showToast: vi.fn() },
      { model, nodeIds: ['a', 'b'], pagePath: null },
    );
    const clip = setClipboard.mock.calls[0]?.[0];
    expect(clip?.nodes?.map((node: Node) => node.id)).toEqual(['a', 'b']);
    expect(clip?.node.id).toBe('a');
  });

  test('cut is copy then one removeNodes mutation', () => {
    const model = page([el('a', 'p'), el('b', 'span'), el('c', 'p')]);
    const setClipboard = vi.fn();
    copyNodes(
      { setClipboard, showToast: vi.fn() },
      { model, nodeIds: ['a', 'b'], pagePath: null },
    );
    const next = removeNodes(model, ['a', 'b']);
    expect(idsOf(next.model.nodes)).toEqual(['c']);
    expect(setClipboard.mock.calls).toHaveLength(1);
  });
});

describe('setNodesHidden of several', () => {
  test('hides every selected node in one model', () => {
    const model = page([el('a', 'p'), el('b', 'span')]);
    const next = setNodesHidden(model, ['a', 'b'], true);
    expect(next.model).not.toBe(model);
    expect(propsOf(next.model.nodes[0])?.['hidden']?.type).toBe('bare');
    expect(propsOf(next.model.nodes[1])?.['hidden']?.type).toBe('bare');
  });
});

describe('duplicateNodes use-case', () => {
  test('one applyMutation copies rules for every selected element', async () => {
    const extender = (edit: UndoCommand) => edit;
    const model = page([el('a', 'p', [], 'ace-8oo2erj1'), el('b', 'span', [], 'hero')]);
    const sheets: SheetText[] = [{ path: 'src/styles/elements.css', css: '.ace-8oo2erj1 { color: red; }' }];
    const runs: { result: MutationResult; opts: MutationOpts }[] = [];
    const applyMutation = vi.fn((run: (m: PageModel) => MutationResult, opts: MutationOpts) => {
      runs.push({ result: run(model), opts });
    });
    await duplicateNodesUseCase(
      {
        applyMutation,
        readElementSheets: async () => sheets,
        commitSheetEdits: async () => extender,
      },
      { model, nodeIds: ['a', 'b'] },
    );
    expect(runs).toHaveLength(1);
    expect(runs[0]?.opts.label).toBe('Duplicate');
    expect(runs[0]?.opts.extendUndo).toBe(extender);
    const copied = classOf(runs[0]?.result.model.nodes[1]);
    expect(isElementClass(copied)).toBe(true);
    expect(copied).not.toBe('ace-8oo2erj1');
  });
});

describe('STRUCTURE_BULK_REASONS', () => {
  test('select-one reason is the menu tooltip', () => {
    expect(STRUCTURE_BULK_REASONS.selectOne).toBe('This action needs one element.');
  });
});
