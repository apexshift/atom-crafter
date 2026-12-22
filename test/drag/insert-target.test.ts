// @vitest-environment node
// Where a new node lands.
// Ported from test/insert-target.js — pure logic plus an optional real-project scan.

import fs from 'fs';
import path from 'path';
import {
  insertTargetFor,
  acceptsChildren,
  acceptsPastedNode,
  tagOfComponent,
  renderedTagsOf,
} from '../../engine/drag/insertTarget.js';
import { childrenOf, type Node } from '../../engine/page/node';
import { parseSlots, rootTag } from '../../engine/astro/slots.ts';
import { parsePage } from '../../engine/astro/parsePage.ts';
describe('insert-target — inside, or beside', () => {
  const model: { nodes: Node[] } = {
    nodes: [
      {
        id: 'sec',
        kind: 'component',
        name: 'Section',
        props: {},
        children: [
          { id: 'img', kind: 'component', name: 'Img', props: {}, children: [] },
          { id: 'wrap', kind: 'component', name: 'ContentWrapper', props: {}, children: [] },
        ],
      },
      { id: 'p', kind: 'element', name: 'p', props: {}, children: [] },
      { id: 'head', kind: 'component', name: 'Heading', props: {}, children: [] },
      { id: 'hr', kind: 'element', name: 'hr', props: {}, children: null },
    ],
  };
  const DIV = { type: 'element' as const, tag: 'div' };
  test('insertable slot lists keep the scanner source order', () => {
    expect(parseSlots('---\n---\n<slot name="footer" /><slot />\n')).toEqual(['footer', 'default']);
  });

  const insertables = [
    { name: 'Section', slots: ['default', 'background'], renderTag: { tag: 'section' } },
    { name: 'ContentWrapper', slots: ['default', 'column2'], renderTag: { tag: 'div' } },
    { name: 'Img', slots: [], renderTag: { tag: 'img' } },
    { name: 'Heading', slots: ['default'], renderTag: { prop: 'tag', tag: 'h2' } },
    { name: 'Paragraph', slots: ['default'], renderTag: { prop: 'tag', tag: 'p' } },
  ];
  const at = (selId: string | null, item: typeof DIV = DIV) => insertTargetFor(model, selId, item, insertables);

  test('a div inserted with the Section selected goes inside it', () => {
    expect(at('sec').parentId === 'sec', ['a div inserted with the Section selected goes inside it', JSON.stringify(at('sec'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at('sec').index === 2, ['at the end of what it already holds', JSON.stringify(at('sec'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('while one that takes no content puts it alongside instead', () => {
    expect(JSON.stringify(at('img')) === JSON.stringify({ parentId: 'sec', index: 1 }), ['while one that takes no content puts it alongside instead', JSON.stringify(at('img'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the tags still decide', () => {
    expect(JSON.stringify(at('hr')) === JSON.stringify({ parentId: null, index: 4 }), ['a void element never holds anything', JSON.stringify(at('hr'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(JSON.stringify(at('p')) === JSON.stringify({ parentId: null, index: 2 }), ['and a <div> inside a <p> lands after the <p>', JSON.stringify(at('p'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const heading: Node = { id: 'h', kind: 'component', name: 'Heading', props: {}, children: [] };
    expect(acceptsChildren(heading, 'p', insertables) === false, 'a <p> is refused by a component that renders a heading').toBe(true);
    expect(acceptsChildren(heading, 'span', insertables) === true, 'while a <span> is fine there').toBe(true);
    expect(tagOfComponent(insertables[3], { props: { tag: { type: 'string', value: 'div' } } }) === 'div', ["and the instance's own tag wins over the component's default", tagOfComponent(insertables[3], { props: { tag: { type: 'string', value: 'div' } } })].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('an inserted component is judged the same way', () => {
    const para = { type: 'component', name: 'Paragraph' } as const;
    const target = insertTargetFor(model, 'head', para, insertables);
    expect(JSON.stringify(target) === JSON.stringify({ parentId: null, index: 3 }), ['a <Paragraph> inserted into a <Heading> lands after it', JSON.stringify(target)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const span = insertTargetFor(model, 'head', { type: 'element', tag: 'span' }, insertables);
    expect(span.parentId === 'head', ['while a <span> goes inside it', JSON.stringify(span)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  // Guard for #624: PalettePanel was calling addComponent(name, null), bypassing
  // insertTargetFor entirely and appending components after the Layout wrapper.
  // The fix wires PalettePanel's onInsert through insertTargetFor first.
  test('a component inserted with a void-child of a container selected lands inside the container — not appended to root (#624)', () => {
    // `img` is a void child of `sec` (a container with slots). Inserting a
    // Section component should land alongside img inside `sec`, not at root
    // (which is what addComponent(name, null) produced before the fix).
    const section = { type: 'component', name: 'Section' } as const;
    const target = insertTargetFor(model, 'img', section, insertables);
    expect(target.parentId === 'sec', ['new component lands inside sec, not at root', JSON.stringify(target)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(target.parentId !== null, ['parentId is not null — not appended to root', JSON.stringify(target)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('with nothing selected it goes at the end', () => {
    expect(JSON.stringify(at(null)) === JSON.stringify({ parentId: null, index: 4 }), ['with nothing selected it goes at the end', JSON.stringify(at(null))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(JSON.stringify(at('frontmatter')) === JSON.stringify({ parentId: null, index: 4 }), 'and the frontmatter row is not a place').toBe(true);
  });

  test('the real components this came from', () => {
    const LUMOS = '/Users/timothyricks/Documents/Projects/lumos-framework/src/components';
    const findComponent = (dir: string, name: string): string | null => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          const hit = findComponent(full, name);
          if (hit) return hit;
        } else if (entry.name === `${name}.astro`) {
          return fs.readFileSync(full, 'utf8');
        }
      }
      return null;
    };
    if (!fs.existsSync(LUMOS)) return;
    for (const [name, slots, tag] of [
      ['Section', true, 'section'],
      ['ContentWrapper', true, 'div'],
      ['Img', false, null],
    ] as const) {
      const src = findComponent(LUMOS, name);
      if (src == null) continue;
      expect(parseSlots(src).includes('default') === slots, [`the real <${name}> ${slots ? 'takes' : 'takes no'} default content`, JSON.stringify(parseSlots(src))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      if (tag) {
        expect((rootTag(src) || {}).tag === tag, [`and renders a <${tag}>`, JSON.stringify(rootTag(src))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    }
  });
});

describe('renderedTagsOf — wrappers (#772)', () => {
  test('collects element tags through nested map/branch wrappers', () => {
    const loop: Node = {
      id: 'loop',
      kind: 'map',
      head: 'items.map((i) => (',
      children: [
        {
          id: 'then',
          kind: 'branch',
          name: 'then',
          children: [{ id: 'h', kind: 'element', name: 'h2', props: {}, children: [] }],
        },
      ],
    };
    expect(renderedTagsOf(loop, [])).toEqual(['h2']);
  });

  test('acceptsPastedNode lets a span-loop into a heading but not an h2-loop', () => {
    const heading: Node = { id: 'h', kind: 'element', name: 'h2', props: {}, children: [] };
    const spans: Node = {
      id: 'a',
      kind: 'map',
      head: 'xs.map((x) => (',
      children: [{ id: 's', kind: 'element', name: 'span', props: {}, children: [] }],
    };
    const heads: Node = {
      id: 'b',
      kind: 'map',
      head: 'xs.map((x) => (',
      children: [{ id: 'i', kind: 'element', name: 'h2', props: {}, children: [] }],
    };
    expect(acceptsPastedNode(heading, spans, [])).toBe(true);
    expect(acceptsPastedNode(heading, heads, [])).toBe(false);
  });
});

describe('insert-target — the document root', () => {
  const doc: { nodes: Node[] } = {
    nodes: [
      {
        id: 'html',
        kind: 'element',
        name: 'html',
        props: {},
        children: [
          { id: 'head', kind: 'element', name: 'head', props: {}, children: [] },
          {
            id: 'body',
            kind: 'element',
            name: 'body',
            props: {},
            children: [{ id: 'h1', kind: 'element', name: 'h1', props: {}, children: [] }],
          },
        ],
      },
    ],
  };

  test('a component inserted with <html> selected lands at the end of <body>', () => {
    expect(insertTargetFor(doc, 'html', { type: 'component', name: 'AbCard' }, [])).toEqual({ parentId: 'body', index: 1 });
  });

  test('so does an element', () => {
    expect(insertTargetFor(doc, 'html', { type: 'element', tag: 'div' }, [])).toEqual({ parentId: 'body', index: 1 });
  });
});

describe('insert-target — a new blank component on each page shape', () => {
  const SLOTTED_LAYOUT = `---\n---\n<html lang="en">\n  <head><title>Verify</title></head>\n  <body>\n    <slot />\n  </body>\n</html>\n`;
  const SLOTLESS_LAYOUT = `---\n---\n<html lang="en"><body><main>Fixed</main></body></html>\n`;
  const insertables = [
    { name: 'VerifyLayout', slots: parseSlots(SLOTTED_LAYOUT) },
    { name: 'ShellLayout', slots: parseSlots(SLOTLESS_LAYOUT) },
    { name: 'AbCard', slots: [] },
  ];
  const DOCUMENT = `---\nimport '../styles/verify.css';\n---\n<html lang="en">\n  <head><title>Verify</title></head>\n  <body><h1>Verify</h1><section></section></body>\n</html>\n`;
  const DOCTYPE_DOCUMENT = `---\n---\n<!doctype html>\n<html lang="en">\n  <head><title>Verify</title></head>\n  <body><h1>Verify</h1></body>\n</html>\n`;
  const FRAGMENT = `---\n---\n<section><h1>Verify</h1></section>\n`;
  const IN_LAYOUT = `---\nimport VerifyLayout from '../layouts/VerifyLayout.astro';\n---\n<VerifyLayout>\n  <h1>Verify</h1>\n  <section></section>\n</VerifyLayout>\n`;
  const IN_SLOTLESS_LAYOUT = `---\nimport ShellLayout from '../layouts/ShellLayout.astro';\n---\n<ShellLayout />\n`;

  const nameOf = (n: Node) => ('name' in n && typeof n.name === 'string' ? n.name : n.kind);
  const all = (nodes: Node[]): Node[] =>
    nodes.flatMap((n) => [n, ...all(childrenOf(n) ?? [])]);

  const landing = (source: string, selected: string | null) => {
    const parsed = parsePage(source);
    if (!parsed.editable) throw new Error('fixture did not parse');
    const { model } = parsed;
    const nodes = all(model.nodes);
    const selId =
      selected === null || selected === 'frontmatter'
        ? selected
        : nodes.find((n) => nameOf(n) === selected)?.id;
    if (selId === undefined) throw new Error(`no ${selected} in fixture`);
    const at = insertTargetFor(model, selId, { type: 'component', name: 'AbCard' }, insertables);
    const parent = at.parentId === null ? null : nodes.find((n) => n.id === at.parentId);
    const siblings = parent ? childrenOf(parent) ?? [] : model.nodes;
    return { parent: parent ? nameOf(parent) : 'top level', after: siblings[at.index - 1] ? nameOf(siblings[at.index - 1]!) : null, last: at.index === siblings.length };
  };

  test.each([
    ['a document, <html> selected', DOCUMENT, 'html', { parent: 'body', after: 'section', last: true }],
    ['a document, <body> selected', DOCUMENT, 'body', { parent: 'body', after: 'section', last: true }],
    ['a document, a <section> selected', DOCUMENT, 'section', { parent: 'section', after: null, last: true }],
    ['a document, nothing selected', DOCUMENT, null, { parent: 'body', after: 'section', last: true }],
    ['a document, frontmatter selected', DOCUMENT, 'frontmatter', { parent: 'body', after: 'section', last: true }],
    ['a document with a doctype, nothing selected', DOCTYPE_DOCUMENT, null, { parent: 'body', after: 'h1', last: true }],
    ['a fragment with one <section>, nothing selected', FRAGMENT, null, { parent: 'top level', after: 'section', last: true }],
    ['a slotted layout, the layout selected', IN_LAYOUT, 'VerifyLayout', { parent: 'VerifyLayout', after: 'section', last: true }],
    ['a slotted layout, a <section> inside it selected', IN_LAYOUT, 'section', { parent: 'section', after: null, last: true }],
    ['a slotted layout, nothing selected', IN_LAYOUT, null, { parent: 'VerifyLayout', after: 'section', last: true }],
    ['a slotted layout, frontmatter selected', IN_LAYOUT, 'frontmatter', { parent: 'VerifyLayout', after: 'section', last: true }],
    ['a slotless layout, the layout selected', IN_SLOTLESS_LAYOUT, 'ShellLayout', { parent: 'top level', after: 'ShellLayout', last: true }],
    ['a slotless layout, nothing selected', IN_SLOTLESS_LAYOUT, null, { parent: 'top level', after: 'ShellLayout', last: true }],
  ])('%s', (_label, source, selected, expected) => {
    expect(landing(source, selected)).toEqual(expected);
  });
});
