// @vitest-environment node
// The renderer's page tree is the Node union — no bag, no index signature.
// These are compile-time checks: `pnpm typecheck` is what fails when a
// variant grows a field it doesn't really carry, or the bag comes back.

import { describe, expect, expectTypeOf, test } from 'vitest';
import type { Node as PageNode, PageModel } from '../../electron-renderer/page/pageModel';
import type { CommentNode, Node } from '../../electron-renderer/page/node';
import { childrenOf, isParent, nameOf, propsOf } from '../../electron-renderer/page/node';

describe('the page model tree is the Node union', () => {
  test('pageModel re-exports the union, not a bag', () => {
    expectTypeOf<PageNode>().toEqualTypeOf<Node>();
    expectTypeOf<PageModel['nodes'][number]>().toEqualTypeOf<Node>();
  });

  test('a comment cannot be asked for src', () => {
    const c: CommentNode = { id: 'c', kind: 'comment', value: 'hi' };
    // @ts-expect-error — comments have no src
    void c.src;
    const n: Node = c;
    // @ts-expect-error — no index signature on the union
    void n.src;
    expect(c.kind).toBe('comment');
  });
});

describe('reading across kinds', () => {
  const comment: Node = { id: 'c', kind: 'comment', value: 'hi' };
  const text: Node = { id: 't', kind: 'text', value: 'Hello' };
  const el: Node = {
    id: 'e',
    kind: 'element',
    name: 'p',
    props: { class: { type: 'string', value: 'x' } },
    children: [text],
  };
  const img: Node = { id: 'i', kind: 'element', name: 'img', props: {}, children: null };
  const branch: Node = { id: 'b', kind: 'branch', name: 'then', children: [el] };
  const style: Node = { id: 's', kind: 'raw', name: 'style', props: {}, inner: 'a{}' };

  test('children: only parent kinds have them, and void stays null', () => {
    expect(childrenOf(el)).toEqual([text]);
    expect(childrenOf(branch)).toEqual([el]);
    expect(childrenOf(img)).toBeNull();
    expect(childrenOf(text)).toBeUndefined();
    expect(childrenOf(comment)).toBeUndefined();
    expect([el, branch, img, text, comment, style].map(isParent)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  test('props: elements, components and raw carry them; a comment does not', () => {
    expect(propsOf(el)).toEqual({ class: { type: 'string', value: 'x' } });
    expect(propsOf(style)).toEqual({});
    expect(propsOf(comment)).toBeUndefined();
  });

  test('name: tags, raw and branches are named; text is not', () => {
    expect([el, style, branch, text, comment].map(nameOf)).toEqual(['p', 'style', 'then', undefined, undefined]);
  });
});
