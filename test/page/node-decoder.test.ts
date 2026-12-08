// @vitest-environment node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parsePage } from '../../engine/astro/parsePage.ts';
import { parseMarkdownPage } from '../../engine/markdown/parse.ts';
import { decodePageModel } from '../../shared/domain/pageModel.ts';
import type { Node } from '../../shared/domain/pageNode.ts';
import { NODE_KINDS } from '../../shared/nodeKinds.ts';

// One of every live kind, nested the way the parser nests them.
function everyKindTree(): unknown[] {
  return [
    { id: 'rl', kind: 'raw-line', value: '<!doctype html>' },
    { id: 'c1', kind: 'comment', value: ' hi ', src: 'ghost.png' },
    {
      id: 'html',
      kind: 'element',
      name: 'html',
      props: { lang: { type: 'string', value: 'en' } },
      children: [
        { id: 'st', kind: 'raw', name: 'style', props: {}, inner: 'a{}' },
        {
          id: 'body',
          kind: 'element',
          name: 'body',
          props: { hidden: { type: 'bare' }, '...rest': { type: 'spread', value: 'rest' } },
          children: [
            { id: 't', kind: 'text', value: 'Hello' },
            { id: 'e', kind: 'expr', value: '{title}' },
            {
              id: 'm',
              kind: 'map',
              head: 'posts.map((p) => (',
              children: [{ id: 'card', kind: 'component', name: 'Card', props: { post: { type: 'expr', value: 'p' } }, children: null }],
            },
            {
              id: 'cd',
              kind: 'cond',
              op: '?',
              test: 'ok',
              children: [
                { id: 'b1', kind: 'branch', name: 'then', children: [{ id: 't2', kind: 'text', value: 'yes' }] },
                { id: 'b2', kind: 'branch', name: 'else', children: [] },
              ],
            },
            {
              id: 'frag',
              kind: 'component',
              name: 'Fragment',
              chunkAggregate: true,
              children: [{ id: 'chunk0', kind: 'chunk-group', name: 'parts', chunkFile: '/p/parts.md', children: [] }],
            },
          ],
        },
      ],
    },
  ];
}

const nodeOf = (input: unknown): Node | null => decodePageModel({ imports: [], nodes: [input] }).model?.nodes[0] ?? null;

function kindsIn(nodes: readonly Node[]): string[] {
  return nodes.flatMap((n) => [n.kind, ...('children' in n && n.children ? kindsIn(n.children) : [])]);
}

describe('decodePageModel', () => {
  test('narrows a valid tree that holds every live kind', () => {
    const { model } = decodePageModel({ nodes: everyKindTree(), imports: [] });
    expect(model).not.toBeNull();
    expect(new Set(kindsIn(model!.nodes))).toEqual(new Set(NODE_KINDS));
    expect(NODE_KINDS).toHaveLength(11);
  });

  test('keeps the wire object itself, round-trip fields and all', () => {
    const wire = { nodes: [{ id: 't', kind: 'text', value: 'a\nb', source: 'a\nb', blankBefore: 1 }], imports: [], format: 'md' };
    expect(decodePageModel(wire).model).toBe(wire);
  });

  test('rejects an unknown kind anywhere in the tree', () => {
    const nested = { id: 'a', kind: 'element', name: 'div', children: [{ id: 'x', kind: 'portal' }] };
    expect(decodePageModel({ nodes: [nested], imports: [] }).model).toBeNull();
    expect(decodePageModel({ nodes: [{ id: 'x', kind: 'portal' }], imports: [] }).model).toBeNull();
  });

  test('rejects a model without nodes or imports arrays', () => {
    expect(decodePageModel(null).model).toBeNull();
    expect(decodePageModel({ nodes: [] }).model).toBeNull();
    expect(decodePageModel({ imports: [] }).model).toBeNull();
    expect(decodePageModel({ imports: [{ name: 'Card' }], nodes: [] }).model).toBeNull();
  });

  test('rejects children that are not a list', () => {
    expect(nodeOf({ id: 'e', kind: 'element', name: 'div', children: 'x' })).toBeNull();
  });
});

describe('a single node', () => {
  test('a comment does not surface ghost fields as typed fields', () => {
    const node = nodeOf({ id: 'c', kind: 'comment', value: 'x', src: 'ghost.png' });
    if (node?.kind !== 'comment') throw new Error('expected a comment');
    // @ts-expect-error — `src` is not a comment field.
    void node.src;
    expect(node.value).toBe('x');
  });

  test('rejects a variant missing a required field', () => {
    expect(nodeOf({ id: 't', kind: 'text' })).toBeNull();
    expect(nodeOf({ id: 'e', kind: 'element' })).toBeNull();
    expect(nodeOf({ kind: 'text', value: 'no id' })).toBeNull();
    expect(nodeOf({ id: 'm', kind: 'map', children: [] })).toBeNull();
    expect(nodeOf({ id: 'g', kind: 'chunk-group', name: 'x', children: [] })).toBeNull();
  });

  test('rejects a prop outside the four PropValue shapes', () => {
    expect(nodeOf({ id: 'e', kind: 'element', name: 'a', props: { href: 'raw string' } })).toBeNull();
    expect(nodeOf({ id: 'e', kind: 'element', name: 'a', props: { href: { type: 'number', value: 1 } } })).toBeNull();
    expect(nodeOf({ id: 'e', kind: 'element', name: 'a', props: { href: undefined } })).not.toBeNull();
  });
});

// Drift guard: what the parsers really emit must decode, or a real page would
// silently drop to code view. Serialized through JSON as the IPC wire does.
describe('real parser output', () => {
  const wire = (model: unknown): unknown => JSON.parse(JSON.stringify(model));
  const corpus = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'corpus');

  test.each(fs.readdirSync(corpus).filter((f) => f.endsWith('.astro')))('%s decodes', (file) => {
    const parsed = parsePage(fs.readFileSync(path.join(corpus, file), 'utf8'));
    if (!parsed.editable) return;
    expect(decodePageModel(wire(parsed.model)).reason).toBeNull();
  });

  test('a markdown page decodes', () => {
    const md = '# Hi\n\nSome *text* <b>x</b>\n\n- a\n- b\n\n```js\nx\n```\n\n---\n\n![i](a.png)\n';
    expect(decodePageModel(wire(parseMarkdownPage(md).model)).reason).toBeNull();
    const mdx = 'import X from "y"\n\n# Hi\n\n<X client:load />\n';
    expect(decodePageModel(wire(parseMarkdownPage(mdx, { mdx: true }).model)).reason).toBeNull();
  });
});
