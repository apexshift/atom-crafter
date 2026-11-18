// @vitest-environment node
// What a component is being given, where it is being edited.
// Ported from test/instance-props.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { resolveInstanceProps, type InstanceNode } from '../../src/component-model/instanceProps.js';
import { dataTree } from '../../src/page/dataSuggest.js';
import type { AstroNode } from '../../electron/parse/astroParser.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const ENTRY = {
  id: 'bloomcraft',
  collection: 'portfolio',
  data: { title: 'BloomCraft', image: '/hero.webp', order: 1, featured: true },
};
const PAGE = {
  frontmatter: 'const projects = await getCollection("portfolio");\nconst SITE = "Remarkable";',
  imports: [],
  ancestorHeads: ['projects.map((project) => ('],
  collectionSamples: { portfolio: ENTRY },
};
const instance = (props: Record<string, { type: string; value?: unknown }>) => ({ kind: 'component', name: 'LinkCard', props });
const expr = (value: string) => ({ type: 'expr', value });
const text = (value: string) => ({ type: 'string', value });
const got = (props: Record<string, { type: string; value?: unknown }>, ctx: typeof PAGE = PAGE) =>
  resolveInstanceProps(instance(props), ctx);

describe('instance-props — resolved, refused, offered', () => {
  test('what it can answer', () => {
    expect(got({ heading: expr('project.data.title') })?.heading === 'BloomCraft', ['a path into the data resolves to the data', JSON.stringify(got({ heading: expr('project.data.title') }))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(got({ href: expr('`/portfolio/${project.id}`') })?.href === '/portfolio/bloomcraft', ['a template literal comes out as the string it builds', JSON.stringify(got({ href: expr('`/portfolio/${project.id}`') }))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(got({ variant: text('cover') })?.variant === 'cover', 'a written string is its own answer').toBe(true);
    expect(got({ render: { type: 'bare' } })?.render === true, 'an attribute with no value means true').toBe(true);
    expect(got({ cols: expr('3') })?.cols === 3, ['a number stays a number', JSON.stringify(got({ cols: expr('3') }))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(got({ overlap: expr('true') })?.overlap === true, 'and a boolean a boolean').toBe(true);
    expect(got({ heading: expr('project?.data.title') })?.heading === 'BloomCraft', ['a value reached the careful way is the same value', JSON.stringify(got({ heading: expr('project?.data.title') }))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(got({ site: expr('SITE') })?.site === 'Remarkable', ['a frontmatter constant resolves too', JSON.stringify(got({ site: expr('SITE') }))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what it refuses to answer', () => {
    const unsure = (props: Record<string, { type: string; value?: unknown }>, why: string) =>
      expect(got(props) === null || !(Object.keys(props)[0] in (got(props) || {})), [why, JSON.stringify(got(props))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    unsure({ meta: expr('formatDate(project.data.date)') }, 'a call is not worked out');
    unsure({ heading: expr('mystery.title') }, 'nor is a name the page never had');
    unsure({ href: expr('`/x/${mystery.id}`') }, 'one unknown piece leaves the whole string unsaid');
    unsure({ tag: expr('null') }, 'and null says nothing at all');
    expect(got({ '...rest': expr('card') }) === null || !('...rest' in (got({ '...rest': expr('card') }) || {})), ['a spread contributes nothing rather than everything', JSON.stringify(got({ '...rest': expr('card') }))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(got({ meta: expr('helper()') }) === null, ['an instance with nothing knowable answers null, not an empty object', JSON.stringify(got({ meta: expr('helper()') }))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(resolveInstanceProps({ kind: 'component' }, PAGE) === null, 'and so does a node with no props at all').toBe(true);
    expect(got({ class: text('card') }) === null, ['the class attribute is left alone', JSON.stringify(got({ class: text('card') }))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what the picker does with it', () => {
    const SCHEMA = [
      { name: 'heading', type: 'string', optional: false },
      { name: 'href', type: 'string', optional: true },
      { name: 'variant', type: 'enum', optional: true, default: 'cover' },
      { name: 'meta', type: 'string', optional: true },
    ];
    const rows = (sample: Record<string, unknown> | null) =>
      Object.fromEntries(
        dataTree({ frontmatter: '', imports: [], propsSample: sample, propsSchema: SCHEMA }).map((n) => [
          n.path,
          n.preview || n.kind,
        ])
      );
    const before = rows(null);
    const after = rows(got({ heading: expr('project.data.title'), href: expr('`/portfolio/${project.id}`') }));
    expect(before.heading === 'string', ['without an instance the props say what they are', JSON.stringify(before)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(after.heading === '"BloomCraft"', ['with one they say what they hold', JSON.stringify(after)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(after.href === '"/portfolio/bloomcraft"', ['every one of them it could work out', JSON.stringify(after)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(after.meta === 'string', ['and the ones it could not still say what they are', JSON.stringify(after)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('against the real project, if it is on this machine', () => {
    const REAL = '/Users/timothyricks/Documents/Projects/remarkable-agency/src/pages/index.astro';
    if (!fs.existsSync(REAL)) return;
    const { parsePage } = require(path.join(__dirname, '..', '..', 'electron', 'parse', 'astroParser.ts'));
    const page = parsePage(fs.readFileSync(REAL, 'utf8'));
    const found: { n: AstroNode; chain: AstroNode[] }[] = [];
    const walk = (list: AstroNode[], chain: AstroNode[]) => {
      for (const n of list) {
        if (n.kind === 'component' && n.name === 'LinkCard') found.push({ n, chain });
        if (Array.isArray(n.children)) walk(n.children, [...chain, n]);
      }
    };
    walk(page.model.nodes, []);
    function asInstanceNode(n: unknown): InstanceNode {
      if (typeof n !== 'object') throw new Error('expected object');
      if (n === null) throw new Error('expected non-null');
      return n as InstanceNode;
    }
    const resolved = found.map(({ n, chain }) =>
      resolveInstanceProps(asInstanceNode(n), {
        frontmatter: page.model.extraFrontmatter || '',
        imports: page.model.imports || [],
        ancestorHeads: chain.filter((c) => c.kind === 'map' && typeof c.head === 'string').map((c) => c.head!),
        collectionSamples: { portfolio: ENTRY },
      })
    );
    expect(found.length > 0, ['the real page has cards to read', `${found.length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(resolved.some((r) => r?.heading === 'BloomCraft' && r?.href === '/portfolio/bloomcraft'), ['and the one in the loop knows its heading and its link', JSON.stringify(resolved)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
