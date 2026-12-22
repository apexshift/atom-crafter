// @vitest-environment node
import { describe, expect, test, vi } from 'vitest';
import { applyElementClassEdit, type Stylesheet } from '../../engine/page/elementClassEdit.ts';
import type { ElementNode } from '../../engine/page/node.ts';
import { moveToClass } from '../../electron-renderer/features/pages/use-cases/moveToClass.ts';
import type { UndoExtender } from '../../engine/page/history.ts';
import { page } from '../helpers/pageModel.ts';

const ELEMENT = 'src/styles/elements.css';
const SURFACE = 'src/styles/site.css';
const OTHER = 'src/styles/extra.css';
const ACE = 'ace-8oo2erj1';

function h1(className: string): ElementNode {
  return {
    id: 'a',
    kind: 'element',
    name: 'h1',
    props: { class: { type: 'string', value: className } },
    children: [],
  };
}

function className(node: ElementNode): string {
  const prop = node.props?.['class'];
  return prop?.type === 'string' ? prop.value : '';
}

function move(stylesheets: Stylesheet[], classNameValue = 'hero', nodeId = 'a') {
  return applyElementClassEdit({
    model: page([h1(ACE)]),
    stylesheets,
    edit: { type: 'move-to-class', nodeId, className: classNameValue, surface: SURFACE },
  });
}

describe('move to a class', () => {
  test('one call moves the rules, adds the shared class, and leaves the element class empty', () => {
    const other: Stylesheet = { path: OTHER, css: 'body { margin: 0; }\n' };
    const stylesheets: Stylesheet[] = [
      {
        path: ELEMENT,
        css: [
          `.${ACE} { color: red; &:hover { color: blue; } }`,
          `.${ACE}:focus { outline: 1px solid red; }`,
          `@media (min-width: 40rem) { .${ACE} { margin: 1rem; } }`,
          '.ace-bbbbbb1i { gap: 1rem; }',
        ].join('\n'),
      },
      { path: SURFACE, css: '.only-in-sheet { color: blue; }\n' },
      other,
    ];
    const result = move(stylesheets);
    const node = result.model.nodes[0];
    expect(node?.kind).toBe('element');
    if (node?.kind !== 'element') throw new Error('expected an element');
    expect(className(node)).toBe(`${ACE} hero`);
    expect(result.notice).toBeNull();
    expect(result.nodeId).toBe('a');
    expect(result.stylesheets[0]?.css).not.toContain(`.${ACE}`);
    expect(result.stylesheets[0]?.css).toContain('.ace-bbbbbb1i');
    expect(result.stylesheets[1]?.css).toContain('.hero');
    expect(result.stylesheets[1]?.css).toContain('.hero:focus');
    expect(result.stylesheets[1]?.css).toContain('@layer ac.shared');
    expect(result.stylesheets[1]?.css).toContain('@media (min-width: 40rem)');
    expect(result.stylesheets[1]?.css).toContain('&:hover');
    expect(result.stylesheets[1]?.css).not.toContain(`.${ACE}`);
    expect(result.stylesheets[2]).toBe(other);
    expect(stylesheets[0]?.css).toContain(`.${ACE}`);
  });

  test('an existing shared class on the element still receives the rules', () => {
    const stylesheets: Stylesheet[] = [
      { path: ELEMENT, css: `.${ACE} { color: red; }\n` },
      { path: SURFACE, css: '@layer ac.shared { .hero { font-size: 2rem; } }\n' },
    ];
    const result = applyElementClassEdit({
      model: page([h1(`${ACE} hero`)]),
      stylesheets,
      edit: { type: 'move-to-class', nodeId: 'a', className: 'hero', surface: SURFACE },
    });
    const node = result.model.nodes[0];
    expect(node?.kind).toBe('element');
    if (node?.kind !== 'element') throw new Error('expected an element');
    expect(className(node)).toBe(`${ACE} hero`);
    expect(result.stylesheets[0]?.css).not.toContain(`.${ACE}`);
    expect(result.stylesheets[1]?.css).toContain('color: red');
    expect(result.stylesheets[1]?.css).toContain('font-size: 2rem');
  });

  test('a missing element class, a missing surface, or an element-class destination changes nothing', () => {
    const stylesheets: Stylesheet[] = [
      { path: ELEMENT, css: `.${ACE} { color: red; }\n` },
      { path: SURFACE, css: '.only-in-sheet { color: blue; }\n' },
    ];
    const noClass = applyElementClassEdit({
      model: page([h1('plain')]),
      stylesheets,
      edit: { type: 'move-to-class', nodeId: 'a', className: 'hero', surface: SURFACE },
    });
    expect(noClass.model.nodes[0] && noClass.model.nodes[0].kind === 'element' ? className(noClass.model.nodes[0]) : '').toBe('plain');
    expect(noClass.stylesheets).toBe(stylesheets);
    const ontoElement = move(stylesheets, 'ace-bbbbbb1i');
    expect(ontoElement.stylesheets).toBe(stylesheets);
    const missingSurface = applyElementClassEdit({
      model: page([h1(ACE)]),
      stylesheets: [{ path: ELEMENT, css: `.${ACE} { color: red; }\n` }],
      edit: { type: 'move-to-class', nodeId: 'a', className: 'hero', surface: SURFACE },
    });
    const node = missingSurface.model.nodes[0];
    expect(node?.kind).toBe('element');
    if (node?.kind !== 'element') throw new Error('expected an element');
    expect(className(node)).toBe(`${ACE} hero`);
    expect(missingSurface.stylesheets).toHaveLength(1);
    expect(missingSurface.stylesheets[0]?.css).toContain(`.${ACE}`);
  });
});

describe('moveToClass use-case', () => {
  test('one applyMutation carries the page edit and the sheet extender', async () => {
    const model = page([h1(ACE)]);
    const sheets: Stylesheet[] = [
      { path: ELEMENT, css: `.${ACE} { color: red; }\n` },
      { path: SURFACE, css: '.only-in-sheet { color: blue; }\n' },
    ];
    const extender: UndoExtender = (edit) => edit;
    const applyMutation = vi.fn((run, _opts) => {
      run(model);
    });
    await moveToClass(
      {
        applyMutation,
        readStyleSheets: async () => sheets,
        commitSheetEdits: async () => extender,
      },
      { model, nodeId: 'a', className: 'hero' },
    );
    expect(applyMutation).toHaveBeenCalledOnce();
    expect(applyMutation.mock.calls[0]?.[1]).toEqual({
      label: 'Move styles to .hero',
      immediate: true,
      extendUndo: extender,
    });
  });
});
