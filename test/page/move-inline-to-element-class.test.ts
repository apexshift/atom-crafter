// @vitest-environment node
import { describe, expect, test, vi } from 'vitest';
import { applyElementClassEdit, type Stylesheet } from '../../engine/page/elementClassEdit.ts';
import type { ElementNode } from '../../engine/page/node.ts';
import { moveInlineToElementClass } from '../../electron-renderer/features/pages/use-cases/moveInlineToElementClass.ts';
import type { UndoExtender } from '../../engine/page/history.ts';
import { page } from '../helpers/pageModel.ts';

const ELEMENT = 'src/styles/elements.css';
const ACE = 'ace-8oo2erj1';

function h1(className: string, style?: string): ElementNode {
  return {
    id: 'a',
    kind: 'element',
    name: 'h1',
    props: {
      class: { type: 'string', value: className },
      ...(style ? { style: { type: 'string' as const, value: style } } : {}),
    },
    children: [],
  };
}

function className(node: ElementNode): string {
  const prop = node.props?.['class'];
  return prop?.type === 'string' ? prop.value : '';
}

describe('move inline style to the element class', () => {
  test('one call writes the declarations onto the element class and clears style', () => {
    const stylesheets: Stylesheet[] = [
      { path: ELEMENT, css: `.${ACE} { font-size: 2rem; }\n` },
    ];
    const result = applyElementClassEdit({
      model: page([h1(ACE, 'color: red; margin: 1rem')]),
      stylesheets,
      edit: { type: 'move-inline-to-element-class', nodeId: 'a' },
    });
    const node = result.model.nodes[0];
    expect(node?.kind).toBe('element');
    if (node?.kind !== 'element') throw new Error('expected an element');
    expect(className(node)).toBe(ACE);
    expect(node.props?.['style']).toBeUndefined();
    expect(result.stylesheets[0]?.css).toContain('color: red');
    expect(result.stylesheets[0]?.css).toContain('margin: 1rem');
    expect(result.stylesheets[0]?.css).toContain('font-size: 2rem');
    expect(result.notice).toBeNull();
  });

  test('a missing inline style changes nothing', () => {
    const stylesheets: Stylesheet[] = [{ path: ELEMENT, css: `.${ACE} { color: red; }\n` }];
    const result = applyElementClassEdit({
      model: page([h1(ACE)]),
      stylesheets,
      edit: { type: 'move-inline-to-element-class', nodeId: 'a' },
    });
    expect(result.model.nodes[0] && result.model.nodes[0].kind === 'element' ? className(result.model.nodes[0]) : '').toBe(ACE);
    expect(result.stylesheets).toBe(stylesheets);
  });
});

describe('moveInlineToElementClass use-case', () => {
  test('one applyMutation carries the page edit and the sheet extender', async () => {
    const model = page([h1(ACE, 'color: red')]);
    const sheets: Stylesheet[] = [{ path: ELEMENT, css: `.${ACE} { font-size: 1rem; }\n` }];
    const extender: UndoExtender = (edit) => edit;
    const applyMutation = vi.fn((run, _opts) => {
      run(model);
    });
    await moveInlineToElementClass(
      {
        applyMutation,
        readStyleSheets: async () => sheets,
        commitSheetEdits: async () => extender,
      },
      { model, nodeId: 'a' },
    );
    expect(applyMutation).toHaveBeenCalledOnce();
    expect(applyMutation.mock.calls[0]?.[1]).toEqual({
      label: 'Move inline style to element class',
      immediate: true,
      extendUndo: extender,
    });
  });
});
