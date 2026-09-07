// Where a new node lands.
// Ported from test/insert-target.js — pure logic plus an optional real-project scan.

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { insertTargetFor, acceptsChildren, tagOfComponent } from '../src/insertTarget.js';

const require = createRequire(import.meta.url);
const { parseSlots, rootTag } = require('../electron/astroParser.js') as {
  parseSlots: (src: string) => string[];
  rootTag: (src: string) => { tag?: string } | null;
};

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('insert-target — inside, or beside', () => {
  const model = {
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
  const DIV = { type: 'element', tag: 'div' };
  const insertables = [
    { name: 'Section', slots: ['default', 'background'], renderTag: { tag: 'section' } },
    { name: 'ContentWrapper', slots: ['default', 'column2'], renderTag: { tag: 'div' } },
    { name: 'Img', slots: [], renderTag: { tag: 'img' } },
    { name: 'Heading', slots: ['default'], renderTag: { prop: 'tag', tag: 'h2' } },
    { name: 'Paragraph', slots: ['default'], renderTag: { prop: 'tag', tag: 'p' } },
  ];
  const at = (selId: string | null, item: any = DIV) => insertTargetFor(model, selId, item, insertables);

  test('a div inserted with the Section selected goes inside it', () => {
    check(
      'a div inserted with the Section selected goes inside it',
      at('sec').parentId === 'sec',
      JSON.stringify(at('sec'))
    );
    check('at the end of what it already holds', at('sec').index === 2, JSON.stringify(at('sec')));
  });

  test('while one that takes no content puts it alongside instead', () => {
    check(
      'while one that takes no content puts it alongside instead',
      JSON.stringify(at('img')) === JSON.stringify({ parentId: 'sec', index: 1 }),
      JSON.stringify(at('img'))
    );
  });

  test('the tags still decide', () => {
    check('a void element never holds anything', JSON.stringify(at('hr')) === JSON.stringify({ parentId: null, index: 4 }), JSON.stringify(at('hr')));
    check(
      'and a <div> inside a <p> lands after the <p>',
      JSON.stringify(at('p')) === JSON.stringify({ parentId: null, index: 2 }),
      JSON.stringify(at('p'))
    );
    const heading = { id: 'h', kind: 'component', name: 'Heading', props: {}, children: [] };
    check(
      'a <p> is refused by a component that renders a heading',
      acceptsChildren(heading, 'p', insertables) === false
    );
    check(
      'while a <span> is fine there',
      acceptsChildren(heading, 'span', insertables) === true
    );
    check(
      "and the instance's own tag wins over the component's default",
      tagOfComponent(insertables[3], { props: { tag: { type: 'string', value: 'div' } } }) === 'div',
      tagOfComponent(insertables[3], { props: { tag: { type: 'string', value: 'div' } } })
    );
  });

  test('an inserted component is judged the same way', () => {
    const para = { type: 'component', name: 'Paragraph' };
    const target = insertTargetFor(model, 'head', para, insertables);
    check(
      'a <Paragraph> inserted into a <Heading> lands after it',
      JSON.stringify(target) === JSON.stringify({ parentId: null, index: 3 }),
      JSON.stringify(target)
    );
    const span = insertTargetFor(model, 'head', { type: 'element', tag: 'span' }, insertables);
    check('while a <span> goes inside it', span.parentId === 'head', JSON.stringify(span));
  });

  test('with nothing selected it goes at the end', () => {
    check('with nothing selected it goes at the end', JSON.stringify(at(null)) === JSON.stringify({ parentId: null, index: 4 }), JSON.stringify(at(null)));
    check('and the frontmatter row is not a place', JSON.stringify(at('frontmatter')) === JSON.stringify({ parentId: null, index: 4 }));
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
      check(
        `the real <${name}> ${slots ? 'takes' : 'takes no'} default content`,
        parseSlots(src).includes('default') === slots,
        JSON.stringify(parseSlots(src))
      );
      if (tag) {
        check(`and renders a <${tag}>`, (rootTag(src) || {}).tag === tag, JSON.stringify(rootTag(src)));
      }
    }
  });
});
