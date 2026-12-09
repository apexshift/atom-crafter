// @vitest-environment node
import {
  identifiersIn,
  namesUsedIn,
  neededFrontmatter,
  unusedDeclarations,
  withStatements,
  withoutDeclarations,
} from '../../electron-renderer/page/frontmatterMove.js';

type FmDecl = { name: string };
type FmImport = { name: string; path: string | undefined };
type FmStatement = { name?: string; statement: string };

const FRONTMATTER = [
  "import Card from '@/components/Card.astro';",
  "import hero from '../assets/hero.png';",
  "const jobs = ['Designer', 'Developer'];",
  'const year = 2026;',
  'const label = `Since ${year}`;',
  "const posts = await getCollection('blog');",
  'export const prerender = true;',
].join('\n');

describe('frontmatter-move — the code behind the markup, when the markup moves', () => {
  describe('what a piece of markup reads', () => {
    const nodes = [
      {
        kind: 'component',
        name: 'Card',
        props: { options: { type: 'expr' as const, value: 'jobs' }, title: { type: 'string' as const, value: 'jobs' } },
        children: [
          { kind: 'map', head: 'posts.map((post) => (', children: [
            { kind: 'expr', value: '{post.data.title}' },
          ] },
          { kind: 'cond', test: 'showFooter && year > 2020', children: [] },
        ],
      },
    ];
    const names = [...namesUsedIn(nodes)].sort();

    test('the component it renders', () => expect(names).toContain('Card'));
    test('a name in a prop expression', () => expect(names).toContain('jobs'));
    test('the list a loop walks', () => expect(names).toContain('posts'));
    test('and what a condition asks about', () => {
      expect(names).toContain('showFooter');
      expect(names).toContain('year');
    });
    test('a loop variable is read where it is used', () => expect(names).toContain('post'));
    test('but a prop that is TEXT is not a name', () =>
      expect(names.filter((n: string) => n === 'jobs').length).toBe(1));
    test('nor is a property of something else', () => {
      expect(names).not.toContain('data');
      expect(names).not.toContain('title');
    });
  });

  describe('names inside templates and strings', () => {
    const said = [...identifiersIn('`Since ${year}` + "not-a-name" + other')].sort();
    test('a hole in a template is read', () => expect(said).toContain('year'));
    test('the words around it are not', () => expect(said).not.toContain('Since'));
    test('and neither is a quoted one', () => expect(said).not.toContain('not'));
    test('a bare name beside them is', () => expect(said).toContain('other'));
  });

  describe('what may go when the markup goes', () => {
    const cardModel = {
      extraFrontmatter: FRONTMATTER,
      nodes: [{ kind: 'component', name: 'Card', props: { options: { type: 'expr' as const, value: 'jobs' } } }],
    };
    const cardDead = unusedDeclarations(cardModel).map((d: FmDecl) => d.name).sort();

    test('a const nothing reads any more is offered up', () => expect(cardDead).toContain('label'));
    test('and so is the one that only fed it', () => expect(cardDead).toContain('year'));
    test('one the markup still reads is kept', () => expect(cardDead).not.toContain('jobs'));
    test('an export is never touched', () => expect(cardDead).not.toContain('prerender'));
    test('and neither are imports — that is another rule', () => expect(cardDead).not.toContain('hero'));
    test('a const nothing reads, but nothing feeds either', () => expect(cardDead).toContain('posts'));

    describe('withoutDeclarations', () => {
      const left = withoutDeclarations(cardModel.extraFrontmatter, cardDead);

      test('what is left still has the live one', () => expect(left).toMatch(/const jobs =/));
      test('and has lost the dead ones', () => expect(left).not.toMatch(/const year|const label/));
      test('with no hole where they were', () => expect(left).not.toMatch(/\n\n\n/));
      test('and the imports untouched', () => {
        expect(left).toMatch(/import Card/);
        expect(left).toMatch(/import hero/);
      });
    });
  });

  describe('a const another const reads is kept', () => {
    test('a const another const reads is kept', () => {
      const model = {
        extraFrontmatter: "const posts = await getCollection('blog');\nconst featured = posts[0];",
        nodes: [{ kind: 'expr', value: '{featured.data.title}' }],
      };
      const dead = unusedDeclarations(model).map((d: FmDecl) => d.name);
      expect(dead).not.toContain('posts');
      expect(dead.length).toBe(0);
    });

    test('a whole dead chain goes', () => {
      const model = {
        extraFrontmatter: "const posts = await getCollection('blog');\nconst featured = posts[0];",
        nodes: [{ kind: 'element', name: 'div' }],
      };
      const dead = unusedDeclarations(model).map((d: FmDecl) => d.name).sort();
      expect(dead.join()).toBe('featured,posts');
    });

    test('a name read deep in the tree is not dead', () => {
      const model = {
        extraFrontmatter: 'const jobs = [1];\nconst other = 2;',
        nodes: [
          { kind: 'element', name: 'div', children: [
            { kind: 'element', name: 'p', props: { 'data-x': { type: 'expr' as const, value: 'other' } } },
          ] },
        ],
      };
      const dead = unusedDeclarations(model).map((d: FmDecl) => d.name);
      expect(dead).not.toContain('other');
      expect(dead.join()).toBe('jobs');
    });

    test('a destructure is not something this takes out', () => {
      const model = {
        extraFrontmatter: 'const { href = "/" } = Astro.props;\nconst used = 1;',
        nodes: [],
      };
      const dead = unusedDeclarations(model).map((d: FmDecl) => d.name);
      expect(dead).not.toContain('href');
    });
  });

  describe('and what has to come with it', () => {
    const nodes = [
      {
        kind: 'component',
        name: 'Card',
        props: { options: { type: 'expr' as const, value: 'jobs' }, src: { type: 'expr' as const, value: 'hero' } },
        children: [{ kind: 'expr', value: '{label}' }],
      },
    ];

    const carried = neededFrontmatter({
      names: namesUsedIn(nodes),
      frontmatter: FRONTMATTER,
      imports: [
        { name: 'Card', path: '@/components/Card.astro' },
        { name: 'hero', path: '../assets/hero.png' },
      ],
      has: () => false,
    });

    test('an import the markup reads comes across', () =>
      expect(carried.imports.map((i: FmImport) => `${i.name}=${i.path}`).sort()).toContain('hero=../assets/hero.png'));
    test("and so does the component's own", () =>
      expect(carried.imports.map((i: FmImport) => `${i.name}=${i.path}`).sort()).toContain('Card=@/components/Card.astro'));
    test('a const it reads comes across', () =>
      expect(carried.statements.map((s: FmStatement) => s.name)).toContain('jobs'));
    test('and one that const reads in turn', () => {
      const names = carried.statements.map((s: FmStatement) => s.name);
      expect(names).toContain('label');
      expect(names).toContain('year');
    });
    test('in the order the file had them', () => {
      const names = carried.statements.map((s: FmStatement) => s.name);
      expect(names.indexOf('jobs')).toBeLessThan(names.indexOf('year'));
      expect(names.indexOf('year')).toBeLessThan(names.indexOf('label'));
    });
    test('nothing it does not read', () =>
      expect(carried.statements.map((s: FmStatement) => s.name)).not.toContain('posts'));

    test('a name the page already knows is left alone', () => {
      const carried2 = neededFrontmatter({
        names: new Set(['jobs', 'label']),
        frontmatter: FRONTMATTER,
        imports: [],
        has: (n: string) => n === 'jobs',
      });
      expect(carried2.statements.some((s: FmStatement) => s.name === 'jobs')).toBe(false);
    });
    test('and the rest still comes', () => {
      const carried2 = neededFrontmatter({
        names: new Set(['jobs', 'label']),
        frontmatter: FRONTMATTER,
        imports: [],
        has: (n: string) => n === 'jobs',
      });
      expect(carried2.statements.some((s: FmStatement) => s.name === 'label')).toBe(true);
    });
  });

  describe('withStatements', () => {
    const before = 'const a = 1;';
    test('what arrives goes after what was there', () =>
      expect(withStatements(before, [{ name: 'b', statement: 'const b = 2;' }])).toBe('const a = 1;\nconst b = 2;'));
    test('into an empty frontmatter too', () =>
      expect(withStatements('', [{ statement: 'const b = 2;' }])).toBe('const b = 2;'));
    test('and nothing arriving changes nothing', () => expect(withStatements(before, [])).toBe(before));
  });
});
