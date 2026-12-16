// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { parsePage } from '../../engine/astro/parsePage.ts';
import { applyElementClassEdit, type ElementClassEdit, type Stylesheet } from '../../engine/page/elementClassEdit.ts';
import type { Node, PageModel } from '../../engine/page/pageModel.ts';
import type { ElementNode } from '../../engine/page/node.ts';
import { page } from '../helpers/pageModel.ts';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const MINTED = 'ace-8oo2erj1';
const OTHER = 'ace-bbbbbb1i';
const COPY = 'ace-k3m7pqvo';

const RULES = [
  `.${MINTED} { color: red; &:hover { color: blue; } }`,
  `.${MINTED}:focus { outline: 1px solid red; }`,
  `@media (min-width: 40rem) { .${MINTED} { margin: 1rem; } }`,
  `.${OTHER} { gap: 1rem; }`,
].join('\n');

function draws(text: string): () => number {
  const values = [...text].map((ch) => (ALPHABET.indexOf(ch) + 0.5) / ALPHABET.length);
  return () => {
    const value = values.shift();
    if (value === undefined) throw new Error('random was drawn more times than seeded');
    return value;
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

function sheets(): Stylesheet[] {
  return [
    { path: 'src/styles/elements.css', css: `${RULES}\n` },
    { path: 'src/styles/site.css', css: `.${MINTED} { color: blue; }\n.hero { color: blue; }\n` },
  ];
}

function edit(
  model: PageModel,
  change: ElementClassEdit,
  stylesheets: readonly Stylesheet[] = sheets(),
  random?: () => number,
) {
  return applyElementClassEdit({
    model,
    stylesheets,
    edit: change,
    ...(random ? { random } : {}),
  });
}

function classWords(node: Node | undefined): string[] {
  if (!node || (node.kind !== 'element' && node.kind !== 'component')) return [];
  const prop = node.props?.['class'];
  return prop?.type === 'string' ? prop.value.split(/\s+/).filter(Boolean) : [];
}

function elementClasses(nodes: readonly Node[]): string[] {
  const out: string[] = [];
  const walk = (list: readonly Node[]) => {
    for (const node of list) {
      for (const word of classWords(node)) {
        if (word.startsWith('ace-')) out.push(word);
      }
      if ('children' in node && Array.isArray(node.children)) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

function parsed(source: string): PageModel {
  const result = parsePage(source);
  if (!result.editable) throw new Error(result.reason);
  return result.model;
}

function findClass(nodes: readonly Node[], name: string): Node | undefined {
  for (const node of nodes) {
    if (classWords(node).includes(name)) return node;
    if ('children' in node && Array.isArray(node.children)) {
      const found = findClass(node.children, name);
      if (found) return found;
    }
  }
  return undefined;
}

function findId(nodes: readonly Node[], name: string): string {
  for (const node of nodes) {
    if ((node.kind === 'component' || node.kind === 'element') && node.name === name) return node.id;
    if ('children' in node && Array.isArray(node.children)) {
      const found = findId(node.children, name);
      if (found) return found;
    }
  }
  throw new Error(`missing ${name}`);
}

describe('applyElementClassEdit copy', () => {
  test('duplicate re-mints the class, copies every element-stylesheet rule, and leaves the original', () => {
    const model = page([el('a', 'h1', [], `hero ${MINTED}`)]);
    const before = sheets();
    const result = edit(model, { type: 'duplicate', nodeId: 'a' }, before, draws('k3m7pq'));
    const copy = result.model.nodes[1];
    expect(classWords(result.model.nodes[0])).toEqual(['hero', MINTED]);
    expect(classWords(copy)).toEqual(['hero', COPY]);
    expect(classWords(model.nodes[0])).toEqual(['hero', MINTED]);
    expect(model.nodes).toHaveLength(1);
    const css = result.stylesheets[0]?.css ?? '';
    expect(css).toContain(`.${MINTED} { color: red; &:hover { color: blue; } }`);
    expect(css).toContain(`.${COPY} { color: red; &:hover { color: blue; } }`);
    expect(css).toContain(`.${MINTED}:focus { outline: 1px solid red; }`);
    expect(css).toContain(`.${COPY}:focus { outline: 1px solid red; }`);
    expect(css).toContain(`@media (min-width: 40rem) { .${MINTED} { margin: 1rem; } .${COPY} { margin: 1rem; } }`);
    expect(before[0]?.css).toBe(`${RULES}\n`);
    expect(result.stylesheets[1]).toBe(before[1]);
    expect(result.notice).toBeNull();
    expect(result.nodeId).toBe(copy?.id);
  });

  test('a copied element with no element class gets one, and a br does not', () => {
    const model = page([
      el('a', 'div', [el('p', 'p', [{ id: 't', kind: 'text', value: 'Hi' }]), el('br', 'br', null)], 'card'),
    ]);
    const before = sheets();
    const result = edit(model, { type: 'duplicate', nodeId: 'a' }, before, draws('k3m7pqm4n5op'));
    const copy = result.model.nodes[1];
    expect(classWords(model.nodes[0])).toEqual(['card']);
    expect(classWords(copy)).toEqual(['card', COPY]);
    const kids = copy && 'children' in copy && Array.isArray(copy.children) ? copy.children : [];
    expect(classWords(kids[0])).toEqual(['ace-m4n5opxm']);
    expect(classWords(kids[1])).toEqual([]);
    expect(kids[0]?.kind).toBe('element');
    expect(result.stylesheets).toBe(before);
    expect(result.notice).toBeNull();
  });

  test('paste onto another page keeps the copied rules in the element stylesheet', () => {
    const clip = el('a', 'h1', [], MINTED);
    const destination = page([el('about', 'h1', [], 'title')]);
    const before = sheets();
    const result = edit(destination, { type: 'paste', node: clip, selectedId: 'about' }, before, draws('k3m7pq'));
    expect(classWords(clip)).toEqual([MINTED]);
    expect(classWords(destination.nodes[0])).toEqual(['title']);
    expect(destination.nodes).toHaveLength(1);
    const pasted = findClass(result.model.nodes, COPY);
    expect(classWords(pasted)).toEqual([COPY]);
    expect(findClass(result.model.nodes, 'title')).toBeTruthy();
    expect(result.stylesheets[0]?.css).toContain(`.${MINTED} { color: red; &:hover { color: blue; } }`);
    expect(result.stylesheets[0]?.css).toContain(`.${COPY} { color: red; &:hover { color: blue; } }`);
    expect(result.stylesheets[1]).toBe(before[1]);
    expect(result.model.nodes.some((node) => node.kind === 'raw')).toBe(false);
    expect(result.notice).toBeNull();
  });

  test('unlink re-mints the inlined classes, mints a missing one, and leaves the component', () => {
    const component = parsed(`<div class="${MINTED}"><p>Hi</p><br /></div>\n`);
    const host = parsed(`---\nimport Card from './Card.astro';\n---\n<Card />\n`);
    const before = sheets();
    const result = edit(
      host,
      { type: 'unlink', instanceId: findId(host.nodes, 'Card'), component, imports: [] },
      before,
      draws('k3m7pqm4n5op'),
    );
    expect(elementClasses(component.nodes)).toEqual([MINTED]);
    expect(host.nodes.some((node) => node.kind === 'component')).toBe(true);
    const classes = elementClasses(result.model.nodes);
    expect(classes).toEqual([COPY, 'ace-m4n5opxm']);
    expect(result.model.nodes.some((node) => node.kind === 'component')).toBe(false);
    const css = result.stylesheets[0]?.css ?? '';
    expect(css).toContain(`.${MINTED} { color: red; &:hover { color: blue; } }`);
    expect(css).toContain(`.${COPY} { color: red; &:hover { color: blue; } }`);
    expect(css).toContain(`.${MINTED}:focus { outline: 1px solid red; }`);
    expect(css).toContain(`.${COPY}:focus { outline: 1px solid red; }`);
    expect(css).not.toContain('.ace-m4n5opxm');
    expect(result.stylesheets[1]).toBe(before[1]);
    expect(before[0]?.css).not.toContain(classes[0] ?? '');
    expect(result.notice).toBeNull();
    expect(result.nodeId).toBeTruthy();
  });
});
