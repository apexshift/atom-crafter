// What a component is being given, where it is being edited.
// Ported from test/instance-props.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { resolveInstanceProps } from '../src/instanceProps.js';
import { dataTree } from '../src/dataSuggest.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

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
const instance = (props: Record<string, unknown>) => ({ kind: 'component', name: 'LinkCard', props });
const expr = (value: string) => ({ type: 'expr', value });
const text = (value: string) => ({ type: 'string', value });
const got = (props: Record<string, unknown>, ctx: typeof PAGE = PAGE) => resolveInstanceProps(instance(props), ctx);

describe('instance-props — resolved, refused, offered', () => {
  test('what it can answer', () => {
    check(
      'a path into the data resolves to the data',
      got({ heading: expr('project.data.title') })?.heading === 'BloomCraft',
      JSON.stringify(got({ heading: expr('project.data.title') }))
    );
    check(
      'a template literal comes out as the string it builds',
      got({ href: expr('`/portfolio/${project.id}`') })?.href === '/portfolio/bloomcraft',
      JSON.stringify(got({ href: expr('`/portfolio/${project.id}`') }))
    );
    check('a written string is its own answer', got({ variant: text('cover') })?.variant === 'cover');
    check('an attribute with no value means true', got({ render: { type: 'bare' } })?.render === true);
    check('a number stays a number', got({ cols: expr('3') })?.cols === 3, JSON.stringify(got({ cols: expr('3') })));
    check('and a boolean a boolean', got({ overlap: expr('true') })?.overlap === true);
    check(
      'a value reached the careful way is the same value',
      got({ heading: expr('project?.data.title') })?.heading === 'BloomCraft',
      JSON.stringify(got({ heading: expr('project?.data.title') }))
    );
    check(
      'a frontmatter constant resolves too',
      got({ site: expr('SITE') })?.site === 'Remarkable',
      JSON.stringify(got({ site: expr('SITE') }))
    );
  });

  test('what it refuses to answer', () => {
    const unsure = (props: Record<string, unknown>, why: string) =>
      check(why, got(props) === null || !(Object.keys(props)[0] in (got(props) || {})), JSON.stringify(got(props)));
    unsure({ meta: expr('formatDate(project.data.date)') }, 'a call is not worked out');
    unsure({ heading: expr('mystery.title') }, 'nor is a name the page never had');
    unsure({ href: expr('`/x/${mystery.id}`') }, 'one unknown piece leaves the whole string unsaid');
    unsure({ tag: expr('null') }, 'and null says nothing at all');
    check(
      'a spread contributes nothing rather than everything',
      got({ '...rest': expr('card') }) === null || !('...rest' in (got({ '...rest': expr('card') }) || {})),
      JSON.stringify(got({ '...rest': expr('card') }))
    );
    check(
      'an instance with nothing knowable answers null, not an empty object',
      got({ meta: expr('helper()') }) === null,
      JSON.stringify(got({ meta: expr('helper()') }))
    );
    check('and so does a node with no props at all', resolveInstanceProps({ kind: 'component' }, PAGE) === null);
    check('the class attribute is left alone', got({ class: text('card') }) === null, JSON.stringify(got({ class: text('card') })));
  });

  test('what the picker does with it', () => {
    const SCHEMA = [
      { name: 'heading', type: 'string', optional: false },
      { name: 'href', type: 'string', optional: true },
      { name: 'variant', type: 'enum', optional: true, default: 'cover' },
      { name: 'meta', type: 'string', optional: true },
    ];
    const rows = (sample: unknown) =>
      Object.fromEntries(
        dataTree({ frontmatter: '', imports: [], propsSample: sample, propsSchema: SCHEMA }).map((n: { path: string; preview?: string; kind: string }) => [
          n.path,
          n.preview || n.kind,
        ])
      );
    const before = rows(null);
    const after = rows(got({ heading: expr('project.data.title'), href: expr('`/portfolio/${project.id}`') }));
    check('without an instance the props say what they are', before.heading === 'string', JSON.stringify(before));
    check('with one they say what they hold', after.heading === '"BloomCraft"', JSON.stringify(after));
    check('every one of them it could work out', after.href === '"/portfolio/bloomcraft"', JSON.stringify(after));
    check(
      'and the ones it could not still say what they are',
      after.meta === 'string',
      JSON.stringify(after)
    );
  });

  test('against the real project, if it is on this machine', () => {
    const REAL = '/Users/timothyricks/Documents/Projects/remarkable-agency/src/pages/index.astro';
    if (!fs.existsSync(REAL)) return;
    const { parsePage } = require(path.join(__dirname, '..', 'electron', 'astroParser.js'));
    const page = parsePage(fs.readFileSync(REAL, 'utf8'));
    const found: { n: any; chain: any[] }[] = [];
    const walk = (list: any[], chain: any[]) => {
      for (const n of list) {
        if (n.kind === 'component' && n.name === 'LinkCard') found.push({ n, chain });
        if (Array.isArray(n.children)) walk(n.children, [...chain, n]);
      }
    };
    walk(page.model.nodes, []);
    const resolved = found.map(({ n, chain }) =>
      resolveInstanceProps(n, {
        frontmatter: page.model.extraFrontmatter || '',
        imports: page.model.imports || [],
        ancestorHeads: chain.filter((c) => c.kind === 'map').map((c) => c.head),
        collectionSamples: { portfolio: ENTRY },
      })
    );
    check('the real page has cards to read', found.length > 0, `${found.length}`);
    check(
      'and the one in the loop knows its heading and its link',
      resolved.some((r: any) => r?.heading === 'BloomCraft' && r?.href === '/portfolio/bloomcraft'),
      JSON.stringify(resolved)
    );
  });
});
