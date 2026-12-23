// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { serializePage } from '../../engine/astro/print.ts';
import { childrenOf, propsOf, type Node } from '../../engine/page/node.ts';
import { findNodeById } from '../../engine/page/pageModelQueries.ts';
import {
  idsForWrap,
  planWrap,
  structureWrapCaps,
  unwrapDiv,
  wrapInDiv,
  STRUCTURE_WRAP_REASONS,
} from '../../engine/page/structureWrap.ts';
import { isElementClass } from '../../shared/elementClass.ts';
import { ELEMENT_STYLESHEET_REL } from '../../shared/cascadeLayers.ts';
import { page } from '../helpers/pageModel.ts';

const MINTED = 'ace-8oo2erj1';
const KEPT_CLASS = 'ace-k1tt3nc8';
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

function draws(text: string): () => number {
  const values = [...text].map((ch) => (ALPHABET.indexOf(ch) + 0.5) / ALPHABET.length);
  return () => {
    const value = values.shift();
    if (value === undefined) throw new Error('random was drawn more times than seeded');
    return value;
  };
}

function el(id: string, name: string, children: Node[] = [], extra: { slot?: string; className?: string } = {}): Node {
  return {
    id,
    kind: 'element',
    name,
    props: {
      ...(extra.slot ? { slot: { type: 'string' as const, value: extra.slot } } : {}),
      ...(extra.className ? { class: { type: 'string' as const, value: extra.className } } : {}),
    },
    children,
  };
}

function wrap(
  model: ReturnType<typeof page>,
  nodeIds: readonly string[],
  id = 'wrap',
) {
  return wrapInDiv({
    model,
    nodeIds,
    id,
    insertables: [],
    random: draws('8oo2er'),
  });
}

function classWords(node: Node | null | undefined): string[] {
  const prop = node && 'props' in node ? propsOf(node)?.['class'] : undefined;
  return prop?.type === 'string' ? prop.value.split(/\s+/).filter(Boolean) : [];
}

function slotOf(node: Node | null | undefined): string | undefined {
  const prop = node && 'props' in node ? propsOf(node)?.['slot'] : undefined;
  return prop?.type === 'string' ? String(prop.value) : undefined;
}

function idsOf(nodes: readonly Node[] | null | undefined): string[] {
  return (nodes ?? []).map((node) => node.id);
}

describe('wrapInDiv', () => {
  test('mints an element class for the wrapper only and leaves wrapped classes alone', () => {
    const kept = 'hero';
    const model = page([
      el('body', 'body', [
        el('h', 'h1', [], { className: `${KEPT_CLASS} ${kept}` }),
        el('p', 'p'),
      ]),
    ]);
    const result = wrap(model, ['h']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const kids = childrenOf(result.mutation.model.nodes[0]) ?? [];
    expect(idsOf(kids)).toEqual(['wrap', 'p']);
    const wrapper = kids[0];
    expect(wrapper?.kind).toBe('element');
    expect(wrapper && 'name' in wrapper ? wrapper.name : null).toBe('div');
    expect(classWords(wrapper)).toEqual([MINTED]);
    expect(isElementClass(classWords(wrapper)[0] ?? '')).toBe(true);
    const heading = childrenOf(wrapper!)?.[0];
    expect(heading?.id).toBe('h');
    expect(classWords(heading)).toEqual([KEPT_CLASS, kept]);
    expect(result.mutation.nodeId).toBe('wrap');
    expect(result.mutation.notice).toBeNull();
    expect(serializePage(result.mutation.model)).toMatch(
      /<div class="ace-8oo2erj1">[\s\S]*<h1 class="ace-k1tt3nc8 hero">/,
    );
  });

  test('several siblings go in one wrapper, in source order', () => {
    const model = page([
      el('body', 'body', [el('a', 'p'), el('b', 'span'), el('c', 'p')]),
    ]);
    const result = wrap(model, ['c', 'a']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const kids = childrenOf(result.mutation.model.nodes[0]) ?? [];
    expect(idsOf(kids)).toEqual(['wrap', 'b']);
    expect(idsOf(childrenOf(kids[0]))).toEqual(['a', 'c']);
  });

  test('a label comment stays on the wrapped element, not the wrapper', () => {
    const note: Node = { id: 'n', kind: 'comment', value: ' Hero ' };
    const model = page([el('body', 'body', [note, el('h', 'h1'), el('p', 'p')])]);
    const result = wrap(model, ['h']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const kids = childrenOf(result.mutation.model.nodes[0]) ?? [];
    expect(idsOf(kids)).toEqual(['wrap', 'p']);
    expect(idsOf(childrenOf(kids[0]))).toEqual(['n', 'h']);
    expect(serializePage(result.mutation.model)).toMatch(/<div class="ace-8oo2erj1">[\s\S]*Hero[\s\S]*<h1/);
  });

  test('non-siblings refuse wrap and the reason is on the cap', () => {
    const nested = el('inner', 'span');
    const model = page([el('body', 'body', [el('h', 'h1', [nested]), el('p', 'p')])]);
    expect(wrap(model, ['h', 'inner'])).toEqual({
      ok: false,
      reason: STRUCTURE_WRAP_REASONS.notSiblings,
    });
    const caps = structureWrapCaps(model, ['h', 'inner'], []);
    expect(caps.wrap).toEqual({ disabled: true, tooltip: STRUCTURE_WRAP_REASONS.notSiblings });
    expect(planWrap(model, ['h', 'p'], []).ok).toBe(true);
  });

  test('html, body, and a parent that cannot hold a Div are refused', () => {
    expect(wrap(page([el('html', 'html')]), ['html'])).toEqual({
      ok: false,
      reason: STRUCTURE_WRAP_REASONS.cannotWrap,
    });
    expect(wrap(page([el('html', 'html', [el('body', 'body')])]), ['body'])).toEqual({
      ok: false,
      reason: STRUCTURE_WRAP_REASONS.cannotWrap,
    });
    expect(wrap(page([el('p', 'p', [el('s', 'span')])]), ['s'])).toEqual({
      ok: false,
      reason: STRUCTURE_WRAP_REASONS.parentCannotHold,
    });
  });

  test('idsForWrap uses the whole selection when the row is in it', () => {
    expect(idsForWrap(['a', 'b'], 'b')).toEqual(['a', 'b']);
    expect(idsForWrap(['a'], 'b')).toEqual(['b']);
    expect(idsForWrap(['frontmatter'], 'h')).toEqual(['h']);
  });
});

describe('unwrapDiv', () => {
  test("deletes the wrapper's element class and its rules from the element stylesheet", () => {
    const childClass = 'keep';
    const model = page([
      el('body', 'body', [
        el('wrap', 'div', [el('h', 'h1', [], { className: childClass })], { className: MINTED }),
      ]),
    ]);
    const sheets = [
      {
        path: `/proj/${ELEMENT_STYLESHEET_REL}`,
        css: `.${MINTED} { color: red; }\n.keep { color: blue; }\n`,
      },
    ];
    const result = unwrapDiv({ model, stylesheets: sheets, nodeId: 'wrap' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(idsOf(childrenOf(result.mutation.model.nodes[0]))).toEqual(['h']);
    expect(findNodeById(result.mutation.model.nodes, 'wrap')).toBeNull();
    expect(classWords(findNodeById(result.mutation.model.nodes, 'h'))).toEqual([childClass]);
    expect(result.mutation.stylesheets[0]?.css).not.toContain(`.${MINTED}`);
    expect(result.mutation.stylesheets[0]?.css).toContain('.keep');
    expect(result.mutation.nodeId).toBe('h');
  });

  test('unwraps the first released child when the wrapper holds several, including a leading comment', () => {
    const note: Node = { id: 'n', kind: 'comment', value: ' Hero ' };
    const model = page([
      el('body', 'body', [
        el('wrap', 'div', [note, el('h', 'h1'), el('p', 'p')]),
        el('after', 'section'),
      ]),
    ]);
    const result = unwrapDiv({ model, nodeId: 'wrap' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(idsOf(childrenOf(result.mutation.model.nodes[0]))).toEqual(['n', 'h', 'p', 'after']);
    expect(result.mutation.nodeId).toBe('h');
  });

  test('unwrap restores the wrapper slot on the released children', () => {
    const model = page([
      el('card', 'div', [
        el('wrap', 'div', [el('h', 'h2'), el('p', 'p')], { slot: 'header', className: MINTED }),
      ]),
    ]);
    const result = unwrapDiv({ model, nodeId: 'wrap' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const kids = childrenOf(result.mutation.model.nodes[0]) ?? [];
    expect(idsOf(kids)).toEqual(['h', 'p']);
    expect(slotOf(kids[0])).toBe('header');
    expect(slotOf(kids[1])).toBe('header');
  });

  test('html, a void, a component, and an empty element cannot unwrap', () => {
    expect(unwrapDiv({ model: page([el('html', 'html', [el('body', 'body')])]), nodeId: 'html' })).toEqual({
      ok: false,
      reason: STRUCTURE_WRAP_REASONS.cannotUnwrap,
    });
    expect(unwrapDiv({ model: page([el('pic', 'img')]), nodeId: 'pic' })).toEqual({
      ok: false,
      reason: STRUCTURE_WRAP_REASONS.cannotUnwrap,
    });
    const card: Node = { id: 'card', kind: 'component', name: 'Card', props: {}, children: [el('h', 'h1')] };
    expect(unwrapDiv({ model: page([card]), nodeId: 'card' })).toEqual({
      ok: false,
      reason: STRUCTURE_WRAP_REASONS.cannotUnwrap,
    });
    expect(unwrapDiv({ model: page([el('empty', 'div')]), nodeId: 'empty' })).toEqual({
      ok: false,
      reason: STRUCTURE_WRAP_REASONS.nothingToUnwrap,
    });
    const caps = structureWrapCaps(page([el('wrap', 'div', [el('h', 'h1'), el('p', 'p')])]), ['h', 'p'], []);
    expect(caps.unwrap).toEqual({ disabled: true, tooltip: STRUCTURE_WRAP_REASONS.unwrapOne });
  });
});
