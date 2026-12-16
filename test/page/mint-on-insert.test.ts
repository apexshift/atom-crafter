// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { parsePage } from '../../engine/astro/parsePage.ts';
import {
  applyElementClassEdit,
  componentAcceptsClass,
  type ElementClassEdit,
  type Stylesheet,
} from '../../engine/page/elementClassEdit.ts';
import type { Node, PageModel } from '../../engine/page/pageModel.ts';
import type { ElementNode } from '../../engine/page/node.ts';
import { isElementClass } from '../../shared/elementClass.ts';
import { page } from '../helpers/pageModel.ts';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const MINTED = 'ace-8oo2erj1';
const NOTICE = "This component doesn't accept a class, so the element class and its rules were removed.";

const SHEETS: Stylesheet[] = [
  { path: 'src/styles/elements.css', css: '.hero { color: red }\n' },
  { path: 'src/styles/site.css', css: '.hero { color: blue }\n' },
];

function draws(text: string): () => number {
  const values = [...text].map((ch) => (ALPHABET.indexOf(ch) + 0.5) / ALPHABET.length);
  return () => {
    const value = values.shift();
    if (value === undefined) throw new Error('random was drawn more times than seeded');
    return value;
  };
}

function refuseMint(): () => number {
  return () => {
    throw new Error('minted');
  };
}

function el(id: string, name: string, children: Node[] | null = [], className?: string): ElementNode {
  return {
    id,
    kind: 'element',
    name,
    props: className ? { class: { type: 'string', value: className } } : {},
    children,
  };
}

function edit(
  model: PageModel,
  change: ElementClassEdit,
  random?: () => number,
  stylesheets: readonly Stylesheet[] = SHEETS,
) {
  return applyElementClassEdit({
    model,
    stylesheets,
    edit: change,
    ...(random ? { random } : {}),
  });
}

function elementClassNames(nodes: readonly Node[]): string[] {
  const out: string[] = [];
  const walk = (list: readonly Node[]) => {
    for (const node of list) {
      if (node.kind === 'element' || node.kind === 'component') {
        for (const key of ['class', 'class:list'] as const) {
          const prop = node.props?.[key];
          if (!prop || (prop.type !== 'string' && prop.type !== 'expr')) continue;
          for (const word of prop.value.split(/["'`\s]+/)) {
            if (isElementClass(word)) out.push(word);
          }
        }
      }
      if ('children' in node && Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

function classWords(model: PageModel, id: string): string[] {
  const node = model.nodes.find((item) => item.id === id);
  if (!node || (node.kind !== 'element' && node.kind !== 'component')) return [];
  const prop = node.props?.['class'];
  return prop?.type === 'string' ? prop.value.split(/\s+/).filter(Boolean) : [];
}

describe('applyElementClassEdit', () => {
  test('inserting a div mints one element class and leaves its text child and the stylesheets alone', () => {
    const node = el('d', 'div', [{ id: 't', kind: 'text', value: 'Hi' }]);
    const result = edit(page([]), { type: 'insert-node', node, target: null }, draws('8oo2er'));
    expect(elementClassNames(result.model.nodes)).toEqual([MINTED]);
    expect(result.model.nodes[0]?.kind).toBe('element');
    expect(result.notice).toBeNull();
    expect(result.nodeId).toBe('d');
    expect(result.stylesheets).toBe(SHEETS);
    expect(node.props).toEqual({});
  });

  test('text, comment, expr, map, and cond inserts mint nothing', () => {
    const nodes: Node[] = [
      { id: 'text', kind: 'text', value: 'Hi' },
      { id: 'comment', kind: 'comment', value: ' note ' },
      { id: 'expr', kind: 'expr', value: '1' },
      { id: 'map', kind: 'map', head: '[].map((item) => (', children: [] },
      { id: 'cond', kind: 'cond', op: '&&', test: 'true', children: [] },
    ];
    for (const node of nodes) {
      const result = edit(page([]), { type: 'insert-node', node, target: null }, refuseMint());
      expect(elementClassNames(result.model.nodes), node.kind).toEqual([]);
      expect(result.notice, node.kind).toBeNull();
      expect(result.stylesheets, node.kind).toBe(SHEETS);
      expect(result.nodeId, node.kind).toBe(node.id);
    }
  });

  test('metadata and void tags mint nothing, and html and body mint one each', () => {
    for (const tag of ['head', 'title', 'meta', 'link', 'base', 'script', 'style', 'template', 'slot', 'br', 'wbr']) {
      const result = edit(page([]), { type: 'insert-node', node: el(tag, tag, null), target: null }, refuseMint());
      expect(elementClassNames(result.model.nodes), tag).toEqual([]);
      expect(result.notice, tag).toBeNull();
      expect(result.nodeId, tag).toBe(tag);
    }
    for (const tag of ['html', 'body']) {
      const result = edit(page([]), { type: 'insert-node', node: el(tag, tag), target: null }, draws('8oo2er'));
      expect(elementClassNames(result.model.nodes), tag).toEqual([MINTED]);
      expect(result.notice, tag).toBeNull();
      expect(result.nodeId, tag).toBe(tag);
    }
  });

  test('a component instance mints a class only when it accepts class', () => {
    const accepted = edit(
      page([]),
      {
        type: 'insert-component',
        name: 'Card',
        target: null,
        importPaths: { relative: './Card.astro' },
        acceptsClass: true,
        nodeId: 'card',
      },
      draws('8oo2er'),
    );
    expect(elementClassNames(accepted.model.nodes)).toEqual([MINTED]);
    expect(accepted.notice).toBeNull();
    expect(accepted.nodeId).toBe('card');
    expect(accepted.stylesheets).toBe(SHEETS);

    const refused = edit(
      page([]),
      {
        type: 'insert-component',
        name: 'Card',
        target: null,
        importPaths: { relative: './Card.astro' },
        acceptsClass: false,
        nodeId: 'plain',
      },
      refuseMint(),
    );
    expect(elementClassNames(refused.model.nodes)).toEqual([]);
    expect(refused.notice).toBeNull();
    expect(refused.nodeId).toBe('plain');
    expect(refused.stylesheets).toBe(SHEETS);
  });

  test('Image and Picture each mint one element class', () => {
    for (const name of ['Image', 'Picture']) {
      const result = edit(
        page([]),
        { type: 'insert-asset', name, target: null, nodeId: name },
        draws('8oo2er'),
      );
      expect(elementClassNames(result.model.nodes), name).toEqual([MINTED]);
      expect(result.notice, name).toBeNull();
      expect(result.nodeId, name).toBe(name);
      expect(result.stylesheets, name).toBe(SHEETS);
    }
  });

  test('changing tag keeps the element class, including a change to br', () => {
    const model = page([el('d', 'div', [], MINTED)]);
    for (const tag of ['section', 'br']) {
      const result = edit(model, { type: 'change-tag', nodeId: 'd', tag }, refuseMint());
      expect(classWords(result.model, 'd'), tag).toEqual([MINTED]);
      expect(result.notice, tag).toBeNull();
      expect(result.nodeId, tag).toBe('d');
      expect(result.stylesheets, tag).toBe(SHEETS);
    }
  });

  test('converting to a component that accepts class keeps the class and the stylesheet', () => {
    const model = page([el('d', 'div', [], MINTED)]);
    const result = edit(model, {
      type: 'change-kind',
      nodeId: 'd',
      name: 'Card',
      insertables: [{ name: 'Card', path: 'src/components/Card.astro' }],
      acceptsClass: true,
    }, refuseMint());
    expect(classWords(result.model, 'd')).toEqual([MINTED]);
    expect(result.stylesheets).toBe(SHEETS);
    expect(result.notice).toBeNull();
    expect(result.nodeId).toBe('d');
  });

  test('converting to a component that refuses class drops the element class and only its element-stylesheet rules', () => {
    const elements = { path: 'src/styles/elements.css', css: `.${MINTED} { color: red }\n.hero { color: blue }\n` };
    const user = { path: 'src/styles/site.css', css: `.${MINTED} { color: red }\n` };
    const stylesheets = [elements, user];
    const result = edit(
      page([el('d', 'div', [], `hero ${MINTED}`)]),
      {
        type: 'change-kind',
        nodeId: 'd',
        name: 'Card',
        insertables: [{ name: 'Card', path: 'src/components/Card.astro' }],
        acceptsClass: false,
      },
      refuseMint(),
      stylesheets,
    );
    expect(classWords(result.model, 'd')).toEqual(['hero']);
    expect(result.stylesheets[0]?.css).not.toContain(MINTED);
    expect(result.stylesheets[0]?.css).toContain('.hero');
    expect(result.stylesheets[1]).toBe(user);
    expect(elements.css).toContain(MINTED);
    expect(result.notice).toBe(NOTICE);
    expect(result.nodeId).toBe('d');
  });

  test('an element class still used by another node stays in the stylesheet', () => {
    const elements = { path: 'src/styles/elements.css', css: `.${MINTED} { color: red }\n` };
    const user = { path: 'src/styles/site.css', css: `.${MINTED} { color: blue }\n` };
    const stylesheets = [elements, user];
    const result = edit(
      page([el('d', 'div', [], MINTED), el('e', 'p', [], MINTED)]),
      {
        type: 'change-kind',
        nodeId: 'd',
        name: 'Card',
        insertables: [{ name: 'Card', path: 'src/components/Card.astro' }],
        acceptsClass: false,
      },
      refuseMint(),
      stylesheets,
    );
    expect(classWords(result.model, 'd')).toEqual([]);
    expect(classWords(result.model, 'e')).toEqual([MINTED]);
    expect(result.stylesheets).toBe(stylesheets);
    expect(result.notice).toBe(NOTICE);
  });
});

describe('parsePage', () => {
  test('a plain div and a page with a body contain no element class', () => {
    for (const source of ['<div></div>\n', '<html><head><title>Hi</title></head><body><div></div></body></html>\n']) {
      const parsed = parsePage(source);
      expect(parsed.editable, source).toBe(true);
      if (!parsed.editable) continue;
      expect(elementClassNames(parsed.model.nodes), source).toEqual([]);
    }
  });
});

describe('componentAcceptsClass', () => {
  test('a class destructure, an alias, and a rest spread accept class', () => {
    expect(componentAcceptsClass('---\nconst { class } = Astro.props;\n---\n<div></div>\n')).toBe(true);
    expect(componentAcceptsClass('---\nconst { class: cls } = Astro.props;\n---\n')).toBe(true);
    expect(componentAcceptsClass('---\nconst { class = "box" } = Astro.props;\n---\n')).toBe(true);
    expect(componentAcceptsClass('---\nconst { title, ...rest } = Astro.props;\n---\n')).toBe(true);
  });

  test('className alone, and a file with neither shape, do not accept class', () => {
    expect(componentAcceptsClass('---\nconst { className } = Astro.props;\n---\n<div class={className}></div>\n')).toBe(false);
    expect(componentAcceptsClass('---\nconst { className: class } = Astro.props;\n---\n')).toBe(false);
    expect(componentAcceptsClass('<div></div>\n')).toBe(false);
  });
});
