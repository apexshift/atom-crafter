// @vitest-environment jsdom
// Making a component out of what's selected.
// Ported from test/component-create.js

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { toComponentName, componentNameError } from '../../electron-renderer/features/props/component-model/componentName.js';
import { propsForExtraction, propsDestructure } from '../../electron-renderer/features/props/component-model/extractProps.js';
import type { Node, PropValue } from '../../engine/page/pageModel.ts';
import { nameOf } from '../../shared/domain/pageNode.ts';
import PalettePanel from '../../electron-renderer/features/components/PalettePanel.jsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { TOOLTIP_OPEN_DELAY } from '../../electron-renderer/primitives/ui/tooltipTimings.ts';
import { parsePage } from '../../engine/astro/parsePage.ts';

function pageModel(source: string) {
  const parsed = parsePage(source);
  if (!parsed.editable) throw new Error(parsed.reason);
  return parsed.model;
}
import { parsePropSchema } from '../../engine/astro/propSchema.ts';

function WithPanelView({ children }: { children: React.ReactNode }) {
  return React.createElement(
    Panel,
    { name: 'manager', available: true },
    React.createElement(Panel.View, { id: 'test' }, children),
  );
}

const require = createRequire(import.meta.url);
function requireComponentFile() {
  const _m = require('../../electron-main/properties/componentFile.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as { componentFile: (opts: Record<string, unknown>) => { rel: string; path: string; text: string } };
}
const { componentFile } = requireComponentFile();
type ParsedNode = { kind: string; name?: string; children?: ParsedNode[]; props?: Record<string, { value: string }> };
type UsageFile = { rel: string; path: string; kind: string; count: number };
type UsageResult = { files: UsageFile[]; total: number };
function requireComponentUsage() {
  const _m = require('../../electron-main/properties/componentUsage.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    componentUsage: (opts: Record<string, unknown>) => UsageResult;
    countIn: (text: string, name: string) => number;
  };
}
const { componentUsage, countIn } = requireComponentUsage();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
describe('component-create — making a component out of what is selected', () => {
  test('the name', () => {
    const named = (input: string, want: string) =>
      expect(toComponentName(input) === want, [`"${input}" is saved as ${want}`, toComponentName(input)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    named('Component name', 'ComponentName');
    named('project card', 'ProjectCard');
    named('Card', 'Card');
    named('buttonArrow', 'ButtonArrow');
    named('ButtonArrow', 'ButtonArrow');
    named('my-cool_card', 'MyCoolCard');
    named('  spaced   out  ', 'SpacedOut');
    named('card 2', 'Card2');
    named('héro card', 'HeroCard');
    named('', '');

    const taken = ['Button', 'ProjectCard', 'BaseLayout'];
    const err = (input: string, expectRe: RegExp | null, why: string) => {
      const got = componentNameError(input, taken);
      expect(expectRe ? !!got && expectRe.test(got) : got === null, [why, JSON.stringify(got)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    };
    err('Card', null, 'a fresh name is fine');
    err('card', null, 'and so is one that only needs capitalising');
    err('', /name/i, 'an empty name is refused');
    err('   ', /name/i, 'and so is a blank one');
    err('!!!', /letters/i, 'so is one with nothing usable in it');
    err('2col', /number/i, "a name can't start with a number");
    err('Button', /already/i, 'a name already in use is refused');
    err('project card', /already/i, 'including one that only collides once converted');
    err('BUTTON', /already/i, 'and one that differs only in case — same file on a Mac');
    err('Fragment', /Astro/i, "Astro's own tag is refused");
    expect(/ProjectCard/.test(componentNameError('project card', taken) || ''), ['and the refusal names the component already there', componentNameError('project card', taken) ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what it reads from the page', () => {
    const el = (name: string, props?: Record<string, PropValue | undefined>, children?: Node[]): Node => ({
      id: name,
      kind: 'element',
      name,
      props: props || {},
      children: children || [],
    });
    const scope = ['title', 'items', 'show', 'count', 'post', 'link'];
    const reads = (node: Node, want: string[], why: string) => {
      const got = propsForExtraction(node, scope);
      expect(JSON.stringify(got) === JSON.stringify(want), [why, JSON.stringify(got)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    };

    reads(el('h2', {}, [{ id: 'e', kind: 'expr', value: 'title' }]), ['title'], 'an expression names a prop');
    reads(el('a', { href: { type: 'expr', value: 'link' } }), ['link'], 'and so does an expression prop');
    reads(
      el('p', {}, [{ id: 't', kind: 'text', value: 'You have {count} of them' }]),
      ['count'],
      'and a hole in a text run'
    );
    reads(el('div', {}, [{ id: 'c', kind: 'cond', op: '&&', test: 'show', children: [] }]), ['show'], 'and a condition');
    reads(
      el('ul', {}, [
        {
          id: 'm',
          kind: 'map',
          head: 'items.map((item) => (',
          children: [el('li', {}, [{ id: 'x', kind: 'expr', value: 'item.name' }])],
        },
      ]),
      ['items'],
      "a loop's data is a prop"
    );
    expect(!propsForExtraction(
        el('ul', {}, [
          {
            id: 'm',
            kind: 'map',
            head: 'items.map((item) => (',
            children: [el('li', {}, [{ id: 'x', kind: 'expr', value: 'item' }])],
          },
        ]),
        [...scope, 'item']
      ).includes('item'), ['but the item it binds is not — it travels with the markup', JSON.stringify(
        propsForExtraction(
          el('ul', {}, [
            {
              id: 'm',
              kind: 'map',
              head: 'items.map((item) => (',
              children: [el('li', {}, [{ id: 'x', kind: 'expr', value: 'item' }])],
            },
          ]),
          [...scope, 'item']
        )
      )].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    reads(el('li', {}, [{ id: 'x', kind: 'expr', value: 'item.name' }]), [], 'a name not in scope is not a prop');
    expect(JSON.stringify(propsForExtraction(el('li', {}, [{ id: 'x', kind: 'expr', value: 'item.name' }]), [...scope, 'item'])) ===
        '["item"]', ['an ancestor loop item is, since the instance sits inside that loop', JSON.stringify(propsForExtraction(el('li', {}, [{ id: 'x', kind: 'expr', value: 'item.name' }]), [...scope, 'item']))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    reads(el('h2', {}, [{ id: 'e', kind: 'expr', value: 'post.data.title' }]), ['post'], 'a chain is one prop, its root');
    reads(el('h2', {}, [{ id: 'e', kind: 'expr', value: 'Math.max(1, 2)' }]), [], 'a global is not a prop');
    reads(el('h2', { class: { type: 'string', value: 'title' } }), [], 'nor is a word that only looks like one');
    reads(el('h2', {}, [{ id: 'e', kind: 'expr', value: '"title"' }]), [], 'nor one inside a string');
    reads(
      el('div', {}, [
        { id: 'a', kind: 'expr', value: 'count' },
        { id: 'b', kind: 'expr', value: 'title' },
        { id: 'c', kind: 'expr', value: 'count' },
      ]),
      ['count', 'title'],
      'each is named once, in the order the markup reads them'
    );
    reads(el('div', {}, []), [], 'markup that reads nothing needs no props');

    expect(propsDestructure(['title', 'items']) === 'const { title, items } = Astro.props;', ['the destructure is what Astro (and this app) reads back as the interface', propsDestructure(['title', 'items'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(propsDestructure([]) === '', ['and there is none without props', propsDestructure([])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  describe('the file', () => {
    let project: string;
    let pagePath: string;
    let card: Record<string, unknown>;
    let imports: { name: string; path: string }[];
    let made: { rel: string; path: string; text: string };

    beforeAll(() => {
      project = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-comp-'));
      fs.mkdirSync(path.join(project, 'src', 'components'), { recursive: true });
      fs.mkdirSync(path.join(project, 'src', 'pages'), { recursive: true });
      pagePath = path.join(project, 'src', 'pages', 'index.astro');
      card = {
        id: 'a',
        kind: 'element',
        name: 'article',
        props: { class: { type: 'string', value: 'project-card' } },
        children: [
          { id: 'b', kind: 'element', name: 'h2', props: {}, children: [{ id: 'c', kind: 'text', value: 'Title' }] },
          { id: 'd', kind: 'component', name: 'Button', props: { label: { type: 'string', value: 'Go' } }, children: null },
        ],
      };
      imports = [
        { name: 'Button', path: '../components/Button.astro' },
        { name: 'Hero', path: '../components/Hero.astro' },
        { name: 'clsx', path: 'clsx' },
        { name: 'Icon', path: '@/components/Icon.astro' },
      ];
      made = componentFile({ projectPath: project, pagePath, name: 'ProjectCard', nodes: [card], imports });
    });

    afterAll(() => {
      fs.rmSync(project, { recursive: true, force: true });
    });

    test('the file holds the markup and the imports it needs', () => {
      expect(made.rel === 'src/components/ProjectCard.astro', ['the file lands in src/components under its own name', made.rel].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/<article class="project-card">/.test(made.text), ['the markup comes across', made.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/<h2>Title<\/h2>/.test(made.text) && /<Button label="Go"/.test(made.text), ['all of it', made.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/import Button from '\.\/Button\.astro'/.test(made.text), ['the import it needs comes with it', made.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!/\.\.\/components\/Button/.test(made.text), ['re-aimed from the new file rather than copied from the page', made.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!/Hero/.test(made.text), ["an import it doesn't use is left behind", made.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const withAlias = componentFile({
        projectPath: project,
        pagePath,
        name: 'Aliased',
        nodes: [{ id: 'x', kind: 'component', name: 'Icon', props: {}, children: null }],
        imports,
      });
      expect(/import Icon from '@\/components\/Icon\.astro'/.test(withAlias.text), ['an alias import is copied exactly as written', withAlias.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const deep = componentFile({
        projectPath: project,
        pagePath: path.join(project, 'src', 'pages', 'blog', 'post.astro'),
        name: 'FromDeep',
        nodes: [{ id: 'y', kind: 'component', name: 'Button', props: {}, children: null }],
        imports: [{ name: 'Button', path: '../../components/Button.astro' }],
      });
      expect(/import Button from '\.\/Button\.astro'/.test(deep.text), ['a path written from a nested page still points at the same file', deep.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const withProps = componentFile({
        projectPath: project,
        pagePath,
        name: 'Titled',
        nodes: [{ id: 'h', kind: 'element', name: 'h2', props: {}, children: [{ id: 'e', kind: 'expr', value: 'title' }] }],
        imports: [],
        props: ['title', 'items'],
      });
      expect(/const \{ title, items \} = Astro\.props;/.test(withProps.text), ['the component takes its props off Astro.props', withProps.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(withProps.text.indexOf('Astro.props') < withProps.text.indexOf('<h2'), ['above the markup that reads them', withProps.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect((() => {
          const schema = parsePropSchema(withProps.text);
          return schema.some((f) => f.name === 'title') && schema.some((f) => f.name === 'items');
        })(), ['and the props panel can read them back', ''].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const junkProps = componentFile({
        projectPath: project,
        pagePath,
        name: 'Junk',
        nodes: [{ id: 'd', kind: 'element', name: 'div', props: {}, children: [] }],
        props: ['ok', 'not a name', '', 'post.data'],
      });
      expect(/const \{ ok \} = Astro\.props;/.test(junkProps.text), ['only real names reach the destructure', junkProps.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const plain = componentFile({
        projectPath: project,
        pagePath,
        name: 'Plain',
        nodes: [{ id: 'z', kind: 'element', name: 'div', props: {}, children: [] }],
        imports,
      });
      expect(!plain.text.startsWith('---'), ['a component that needs no imports gets no ---', plain.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/<div><\/div>|<div>\s*<\/div>/.test(plain.text), ['and is still the markup', plain.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a folder under src/components', () => {
      const nested = componentFile({
        projectPath: project,
        pagePath,
        name: 'NestedCard',
        folder: 'marketing',
        nodes: [card],
        imports,
      });
      expect(nested.rel).toBe('src/components/marketing/NestedCard.astro');
      expect(nested.text).toMatch(/import Button from '\.\.\/Button\.astro'/);

      const node = { id: 'z', kind: 'element', name: 'div', props: {}, children: [] };
      const rooted = componentFile({ projectPath: project, pagePath, name: 'RootTwin', folder: '', nodes: [node] });
      const plain = componentFile({ projectPath: project, pagePath, name: 'RootTwin', nodes: [node] });
      expect(rooted).toEqual(plain);
      expect(rooted.rel).toBe('src/components/RootTwin.astro');

      for (const folder of ['..', 'ui/../secret', '/tmp', 'ui\\secret', '.']) {
        expect(() => componentFile({
          projectPath: project, pagePath, name: 'Nope', folder, blank: true,
        })).toThrow(/invalid folder/i);
      }

      const widgets = path.join(project, 'src', 'components', 'widgets', 'Button.astro');
      const forms = path.join(project, 'src', 'components', 'forms', 'Button.astro');
      fs.mkdirSync(path.dirname(widgets), { recursive: true });
      fs.mkdirSync(path.dirname(forms), { recursive: true });
      fs.writeFileSync(widgets, '<button>widgets</button>\n');
      fs.writeFileSync(forms, '<button>forms</button>\n');
      expect(() => componentFile({
        projectPath: project, pagePath, name: 'Button', folder: 'marketing', nodes: [card],
      })).toThrow(/already/i);
      expect(fs.readFileSync(widgets, 'utf8')).toBe('<button>widgets</button>\n');
      expect(fs.readFileSync(forms, 'utf8')).toBe('<button>forms</button>\n');
      expect(fs.existsSync(path.join(project, 'src', 'components', 'marketing', 'Button.astro'))).toBe(false);
    });

    test('a converted component gets a style block and a script block', () => {
      expect(/<style>\s*<\/style>/.test(made.text) && /<script>\s*<\/script>/.test(made.text), ['both blocks are added', made.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(made.text.indexOf('</article>') < made.text.indexOf('<style>') && made.text.indexOf('<style>') < made.text.indexOf('<script>'), ['after the markup, style before script', made.text].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(made.text.endsWith('</script>\n'), ['and the file ends cleanly', JSON.stringify(made.text.slice(-20))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const model = pageModel(made.text);
      expect(model.nodes.slice(-2).map((n) => n.kind), 'they parse as blocks of their own').toEqual(['raw', 'raw']);
    });

    test('what it refuses', () => {
      const refuses = (what: string, run: () => void, expectRe: RegExp) => {
        let message: string | null = null;
        try {
          run();
        } catch (e: unknown) {
          message = String(e instanceof Error ? e.message : e);
        }
        expect(!!message && expectRe.test(message), [what, message === null ? 'no error' : message].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      };
      refuses(
        'a lowercase name never reaches the disk — Astro would read it as an HTML tag',
        () => componentFile({ projectPath: project, pagePath, name: 'card', nodes: [card] }),
        /capital/i
      );
      refuses(
        'nor does a name with a space still in it',
        () => componentFile({ projectPath: project, pagePath, name: 'Project Card', nodes: [card] }),
        /capital/i
      );
      refuses(
        'and there has to be something to make it from',
        () => componentFile({ projectPath: project, pagePath, name: 'Empty', nodes: [] }),
        /nothing/i
      );

      fs.mkdirSync(path.dirname(made.path), { recursive: true });
      fs.writeFileSync(made.path, made.text, 'utf8');
      refuses(
        'a second component of the same name is refused',
        () => componentFile({ projectPath: project, pagePath, name: 'ProjectCard', nodes: [card] }),
        /already/i
      );
      refuses(
        'and so is one that differs only in case — the same file on a Mac',
        () => componentFile({ projectPath: project, pagePath, name: 'Projectcard', nodes: [card] }),
        /already/i
      );
      expect(/ProjectCard/.test(
          (() => {
            try {
              componentFile({ projectPath: project, pagePath, name: 'Projectcard', nodes: [card] });
            } catch (e: unknown) {
              return e instanceof Error ? e.message : String(e);
            }
            return '';
          })()
        ), ['the refusal names the file that is already there', ''].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('it round-trips', () => {
      const reparsed = pageModel(fs.readFileSync(made.path, 'utf8'));
      const root = reparsed.nodes.find((n) => n.kind === 'element');
      expect(!!root, ['the written file parses back', JSON.stringify(reparsed.nodes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(root?.name === 'article', ['as the same element', root?.name].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const classAttr = root?.props?.['class'];
      const classValue = classAttr && classAttr.type !== 'bare' ? classAttr.value : undefined;
      expect(classValue === 'project-card', ['with its classes', JSON.stringify(root?.props)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect((root?.children || []).length === 2, ['and its children', JSON.stringify((root?.children || []).map((c) => nameOf(c)))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(reparsed.imports.some((i) => i.name === 'Button'), ['and the import is one the file itself declares', JSON.stringify(reparsed.imports)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  test('where a component is used', () => {
    const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-usage-'));
    try {
      const put = (rel: string, text: string) => {
        const abs = path.join(proj, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, text, 'utf8');
        return abs;
      };
      const selfPath = put('src/components/Section.astro', '<section><slot /></section>\n');
      put('src/pages/index.astro', '<Section />\n<Section>\n  <p>hi</p>\n</Section>\n');
      put('src/pages/blog/post.astro', '<Section class="x" />\n');
      put('src/layouts/Base.astro', '<Section />\n<Section />\n<Section />\n');
      put('src/components/Hero.astro', '<div>no instances here</div>\n');
      put(
        'src/components/Talker.astro',
        '---\nconsole.warn("[lib] <Section variant=\'a\'> needs a parent");\n---\n<Section />\n'
      );
      put('src/pages/notes.md', '---\ntitle: Notes\n---\n\n<Section />\n');
      put('tsconfig.json', '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }');
      put('src/layouts/BaseLayout.astro', '<html><slot /></html>\n');
      put('src/pages/aliased.astro', '---\nimport Layout from "@/layouts/BaseLayout.astro";\n---\n<Layout><p>hi</p></Layout>\n');
      put('src/pages/relative.astro', '---\nimport Shell from "../layouts/BaseLayout.astro";\n---\n<Shell />\n<Shell />\n');
      put('src/pages/decoy-import.astro', '---\nimport Section from "../components/other/Section.astro";\n---\n<Section />\n');
      put('src/components/other/Section.astro', '<div />\n');
      put('src/pages/decoys.astro', '<SectionList />\n<MySection />\n</Section>\n');

      const found = componentUsage({ projectPath: proj, name: 'Section', exclude: selfPath });
      const byRel = Object.fromEntries(found.files.map((f) => [f.rel, f]));
      expect(found.files.length === 5, ['every file holding one is listed', JSON.stringify(found.files.map((f) => f.rel))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(byRel['src/components/Talker.astro']?.count === 1, ['a name written in the frontmatter is code talking, not an instance', JSON.stringify(byRel['src/components/Talker.astro'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(byRel['src/pages/notes.md']?.count === 1, ['a markdown page counts — it renders components too', JSON.stringify(byRel['src/pages/notes.md'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(byRel['src/pages/index.astro']?.count === 2, ['with how many each holds', JSON.stringify(byRel['src/pages/index.astro'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(found.total === 8, ['the total is the number the palette shows', String(found.total)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(byRel['src/pages/blog/post.astro']?.kind === 'page' && byRel['src/layouts/Base.astro']?.kind === 'layout', ['a page is known to be a page, a layout a layout', JSON.stringify(found.files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(found.files[0].rel === 'src/layouts/Base.astro', ['the busiest file leads', found.files[0].rel].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!byRel['src/components/Hero.astro'], ["a file with none of them isn't listed", 'Hero listed'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!byRel['src/components/Section.astro'], ['and neither is the component itself', 'listed itself'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!byRel['src/pages/decoys.astro'], ['a longer name that starts the same is a different component', JSON.stringify(byRel['src/pages/decoys.astro'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(countIn('</Section>', 'Section') === 0, ['a closing tag is not an instance', String(countIn('</Section>', 'Section'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(countIn('---\nconst a = "<Section />";\n---\n<Section />\n', 'Section') === 1, ['and neither is a mention up in the frontmatter', String(countIn('---\nconst a = "<Section />";\n---\n<Section />\n', 'Section'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/instancesIn\(text, \{ file, targetPath: comp\.path/.test(fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'project', 'project.ts'), 'utf8')), ['the palette counts with this same function', 'project:scan counts instances its own way again'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(componentUsage({ projectPath: proj, name: 'Hero' }).files.length === 0, ['an unused component says so plainly', ''].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const layout = componentUsage({
        projectPath: proj,
        name: 'BaseLayout',
        exclude: path.join(proj, 'src/layouts/BaseLayout.astro'),
      });
      const layoutBy = Object.fromEntries(layout.files.map((f) => [f.rel, f.count]));
      expect(layoutBy['src/pages/aliased.astro'] === 1, ['a component imported under another name still counts', JSON.stringify(layout.files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(layoutBy['src/pages/relative.astro'] === 2, ['however the import is written — alias or relative path', JSON.stringify(layout.files)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(layout.total === 3, ['and the total is what the palette will show', String(layout.total)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!byRel['src/pages/decoy-import.astro'], ['a file that means a different component by that name is not counted', JSON.stringify(byRel['src/pages/decoy-import.astro'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    } finally {
      fs.rmSync(proj, { recursive: true, force: true });
    }
  });

  test('a blank component starts with a div, a style block and a script block', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blank-comp-'));
    try {
      const out = componentFile({ projectPath: dir, pagePath: path.join(dir, 'src/pages/index.astro'), name: 'Fresh', blank: true });
      expect(out.rel).toBe('src/components/Fresh.astro');
      const model = pageModel(out.text);
      expect(model.nodes.map((n) => n.kind)).toEqual(['element', 'raw', 'raw']);
      expect(out.text).toContain('const { class: className } = Astro.props;');
      expect(out.text).toMatch(/<div class=\{className\}><\/div>[\s\S]*<style>[\s\S]*<script>/);
      expect(() => componentFile({ projectPath: dir, pagePath: '', name: 'lower', blank: true })).toThrow(/capital/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('the New component button asks for a name and creates a blank one', async () => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const blanks: { name: string; folder?: string }[] = [];
    const foldersMade: string[] = [];
    try {
      await act(async () => {
        root.render(
          React.createElement(WithPanelView, null,
            React.createElement(PalettePanel, {
              components: [
                { path: '/p/src/components/Button.astro', name: 'Button', folder: '', instances: 0 },
                { path: '/p/src/components/Form/Fields/Input.astro', name: 'Input', folder: 'Form/Fields', instances: 0 },
              ],
              folders: ['marketing', 'Form', 'Form/Fields'],
              devUrl: null,
              onInsert: () => {},
              toComponentName,
              componentNameError,
              onDragBegin: () => {},
              createFrom: { reason: 'Select an element on the canvas first.' },
              onCreateComponent: () => {},
              onCreateBlankComponent: (name: string, options?: { folder?: string }) => blanks.push({ name, folder: options?.folder }),
              onCreateFolder: (name: string) => foldersMade.push(name),
              onDeleteComponent: () => {},
              onUsage: async () => ({ files: [] }),
              pageInstances: () => [],
              onOpenUsage: () => {},
              onSelectInstance: () => {},
            })
          )
        );
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(container.querySelector('button[aria-label="New folder"]')).not.toBeNull();
      expect(container.querySelector('button[aria-label="Delete marketing folder"]')).not.toBeNull();
      expect(container.querySelector('button[aria-label="Delete Form folder"]')).not.toBeNull();
      expect(container.querySelector('button[aria-expanded="false"]')).not.toBeNull();
      expect(container.textContent).not.toContain('Input');
      await act(async () => {
        container.querySelector<HTMLButtonElement>('button[aria-label="New folder"]')!.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      const folderName = container.querySelector<HTMLInputElement>('input[aria-label="New folder name"]')!;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      await act(async () => {
        setter!.call(folderName, 'widgets');
        folderName.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(foldersMade).toEqual(['widgets']);
      const btn = container.querySelector<HTMLButtonElement>('button[aria-label="New component"]')!;
      expect(btn.disabled, 'it needs no selection').toBe(false);
      await act(async () => { btn.click(); await new Promise((r) => setTimeout(r, 10)); });
      const field = document.querySelector<HTMLInputElement>('.modal input')!;
      expect(field.value).toBe('');
      expect(document.querySelector('.modal .check-row'), 'no props offer for a blank one').toBeNull();
      const folderField = document.querySelector<HTMLInputElement>('input[aria-label="Folder"]')!;
      expect(folderField).not.toBeNull();
      expect([...document.querySelectorAll('#component-folders option')].map((o) => o.getAttribute('value'))).toEqual(['marketing', 'Form', 'Form/Fields']);
      await act(async () => {
        setter!.call(field, 'hero box');
        field.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 5));
      });
      expect(document.querySelector('.modal .hint-text code')?.textContent).toBe('src/components/HeroBox.astro');
      await act(async () => {
        setter!.call(folderField, 'marketing');
        folderField.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 5));
      });
      expect(document.querySelector('.modal .hint-text code')?.textContent).toBe('src/components/marketing/HeroBox.astro');
      const create = [...document.querySelectorAll<HTMLButtonElement>('.modal-footer button')].find((b) => /Create/.test(b.textContent || ''))!;
      await act(async () => { create.click(); await new Promise((r) => setTimeout(r, 10)); });
      expect(blanks).toEqual([{ name: 'HeroBox', folder: 'marketing' }]);
      expect(document.querySelector('.modal')).toBeNull();
      expect(container.querySelector('button[aria-label="Convert to component"]')).not.toBeNull();
    } finally {
      root.unmount();
      container.remove();
    }
  });

  test('each listed component has a delete button that reports which one', async () => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const deleted: string[] = [];
    try {
      await act(async () => {
        root.render(
          React.createElement(WithPanelView, null,
            React.createElement(PalettePanel, {
              components: [
                { path: '/p/src/components/Button.astro', name: 'Button', folder: '', instances: 2 },
                { path: '/p/src/components/Card.astro', name: 'Card', folder: '', instances: 0 },
              ],
              devUrl: null,
              onInsert: () => {},
              toComponentName,
              componentNameError,
              onDragBegin: () => {},
              createFrom: { reason: 'x' },
              onCreateComponent: () => {},
              onCreateBlankComponent: () => {},
              onDeleteComponent: (c: { name: string }) => deleted.push(c.name),
              onUsage: async () => ({ files: [] }),
              pageInstances: () => [],
              onOpenUsage: () => {},
              onSelectInstance: () => {},
            })
          )
        );
        await new Promise((r) => setTimeout(r, 10));
      });
      // One group, so it starts open.
      const del = container.querySelectorAll('button.palette-delete');
      expect(del.length).toBe(2);
      await act(async () => { container.querySelector<HTMLButtonElement>('button[aria-label="Delete Card"]')!.click(); });
      expect(deleted).toEqual(['Card']);
    } finally {
      root.unmount();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('the panel', async () => {
    // ShortcutTooltip reads the platform off the bridge.
    // Two opens each wait TOOLTIP_OPEN_DELAY, 2000ms. The 5000ms default
    // runs out on Windows before the second tip appears.
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const created: { name: string; withProps?: boolean }[] = [];
    const opened: string[] = [];
    let instancesHere: { id: string }[] = [];
    let usageAnswer: UsageResult | { error: string } = { files: [], total: 0 };
    let request = 0;
    const render = (createFrom: { reason: string } | { name: string; label: string; props: string[] }) =>
      act(async () => {
        root.render(
          React.createElement(WithPanelView, null,
            React.createElement(PalettePanel, {
              createRequest: request,
              components: [
                { path: '/p/src/components/Button.astro', name: 'Button', folder: '', instances: 2 },
                { path: '/p/src/components/ProjectCard.astro', name: 'ProjectCard', folder: '', instances: 0 },
              ],
              devUrl: null,
              onInsert: () => {},
              toComponentName,
              componentNameError,
              onDragBegin: () => {},
              createFrom,
              onCreateComponent: (name: string, options: { withProps?: boolean }) => created.push({ name, ...options }),
              onCreateBlankComponent: () => {},
              onDeleteComponent: () => {},
              onUsage: async () => usageAnswer,
              pageInstances: () => instancesHere,
              onOpenUsage: (entry: { rel: string }) => opened.push(entry.rel),
              onSelectInstance: (id: string) => opened.push(`node:${id}`),
            })
          )
        );
        await new Promise((r) => setTimeout(r, 10));
      });

    const makeButton = () => [...container.querySelectorAll<HTMLButtonElement>('.panel__head button')].pop();

    try {
      await render({ reason: 'Select an element on the canvas first.' });
      expect(makeButton()?.disabled === true, ['with nothing selected the button is dead', String(makeButton()?.disabled)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const hover = async () => {
        const anchor = [...container.querySelectorAll('.tip-anchor')].pop();
        await act(async () => {
          anchor?.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
          await new Promise((r) => setTimeout(r, TOOLTIP_OPEN_DELAY + 100));
        });
      };
      const tip = () => document.querySelector('[role="tooltip"]');
      expect(!tip(), ['nothing appears the instant it is hovered', tip()?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await hover();
      expect(/select an element/i.test(tip()?.textContent || ''), ['resting on it says what to do instead', tip()?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await render({ name: 'ProjectCard', label: '<article>', props: [] });
      expect(makeButton()?.disabled === false, ['with an element selected it is live', String(makeButton()?.disabled)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await hover();
      expect(/convert to component/i.test(tip()?.textContent || '') && /⇧⌘A/.test(tip()?.textContent || ''), ['and the tooltip names the shortcut that does the same thing', tip()?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await act(async () => {
        makeButton()!.click();
        await new Promise((r) => setTimeout(r, 10));
      });

      const field = () => document.querySelector<HTMLInputElement>('.modal input');
      const createBtn = () =>
        [...document.querySelectorAll<HTMLButtonElement>('.modal-footer button')].find((b) => /Create/.test(b.textContent || ''));
      expect(!!field(), ['the name is asked for', 'no dialog'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(field()?.value === 'ProjectCard', ['prefilled with the name the element already goes by', field()?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(createBtn()?.disabled === true, ['a name already in use blocks Create', String(createBtn()?.disabled)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/already/i.test(document.querySelector('.modal .error-text')?.textContent || ''), ['and says so', document.querySelector('.modal .error-text')?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const type = async (value: string) => {
        const el = field()!;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        await act(async () => {
          setter!.call(el, value);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise((r) => setTimeout(r, 5));
        });
      };

      await type('Component name');
      expect(field()?.value === 'Component name', ['a typed name is left as typed while typing', field()?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/ComponentName\.astro/.test(document.querySelector('.modal .hint-text')?.textContent || ''), ['but the dialog shows what it will be saved as', document.querySelector('.modal .hint-text')?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(createBtn()?.disabled === false, ['and it can be created', String(createBtn()?.disabled)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await act(async () => {
        createBtn()!.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(created[0]?.name === 'ComponentName', ['creating passes the converted name', JSON.stringify(created)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!document.querySelector('.modal'), ['and the dialog closes', 'still open'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      created.length = 0;
      await render({ name: 'Card', label: '<article>', props: ['title', 'items'] });
      await act(async () => {
        makeButton()!.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      const offer = () => document.querySelector('.modal .check-row');
      expect(!!offer(), ['the values it reads are offered as props', 'no offer'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/title/.test(offer()?.textContent || '') && /items/.test(offer()?.textContent || ''), ['named, so you can see what it will take', offer()?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(offer()?.querySelector('input')?.checked === true, ['taken by default', 'unchecked'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await act(async () => {
        createBtn()!.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(created[0]?.withProps === true, ['so creating takes them', JSON.stringify(created)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      created.length = 0;
      await act(async () => {
        makeButton()!.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      await act(async () => {
        offer()!.querySelector('input')!.click();
        await new Promise((r) => setTimeout(r, 5));
      });
      expect(offer()?.querySelector('input')?.checked === false, ['and it can be turned off', 'still checked'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await act(async () => {
        createBtn()!.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(created[0]?.withProps === false, ['which is passed through', JSON.stringify(created)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await render({ name: 'Card', label: '<article>', props: [] });
      expect(!document.querySelector('.modal'), ['nothing is open to start with', 'a dialog was open'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      request += 1;
      await render({ name: 'Card', label: '<article>', props: [] });
      expect(!!document.querySelector('.modal'), ['the shortcut asks for the name', 'no dialog'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await act(async () => {
        [...document.querySelectorAll<HTMLButtonElement>('.modal-footer button')]
          .find((b) => /Cancel/.test(b.textContent || ''))!
          .click();
        await new Promise((r) => setTimeout(r, 5));
      });
      expect(!document.querySelector('.modal'), ['cancelling closes it', 'still open'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      request += 1;
      await render({ name: 'Card', label: '<article>', props: [] });
      expect(!!document.querySelector('.modal'), ['and pressing it again asks again', 'no dialog'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await act(async () => {
        [...document.querySelectorAll<HTMLButtonElement>('.modal-footer button')]
          .find((b) => /Cancel/.test(b.textContent || ''))!
          .click();
        await new Promise((r) => setTimeout(r, 5));
      });
      request += 1;
      await render({ reason: 'Select an element on the canvas first.' });
      expect(!document.querySelector('.modal'), ['with nothing selected it asks nothing', 'asked for a name with nothing to name'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const appSource = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'app', 'App.tsx'), 'utf8').replace(/"/g, "'");
      // makeComponent shortcut handler was extracted to useUndoShortcuts.ts
      const shortcutsSource = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'features', 'pages', 'useUndoShortcuts.ts'), 'utf8').replace(/"/g, "'");
      // requestConvert lives with the page edit actions (#706).
      const sessionSource = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'features', 'pages', 'usePageEditActions.ts'), 'utf8').replace(/"/g, "'");
      const makeCompSrc = shortcutsSource.indexOf("case 'makeComponent':") >= 0 ? shortcutsSource : appSource;
      const binding = makeCompSrc.slice(
        makeCompSrc.indexOf("case 'makeComponent':") - 50,
        makeCompSrc.indexOf("case 'makeComponent':") + 400
      );
      expect(/case 'makeComponent':/.test(binding), ['⌘⇧A is bound', binding.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/requestConvertRef\.current\(\)/.test(binding), ['and asks for the convert dialog', binding].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const convertSrc = appSource.indexOf('const requestConvert = useCallback') >= 0 ? appSource : sessionSource;
      const convertStart = convertSrc.indexOf('const requestConvert = useCallback');
      // requestConvertRef may appear before or after the callback — take 400 chars from the callback.
      const convertFn = convertSrc.slice(convertStart, convertStart + 400);
      // setManagerView is a proxy for useWorkspaceStore.getState().setView; either form is valid after #705.
      expect(/setManagerView\('manager',\s*'components'\)/.test(convertFn) || /setView\('manager',\s*'components'\)/.test(convertFn), ['which takes you to the Components panel', convertFn].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/bumpCreateRequest/.test(convertFn), ['and sends the request this panel answers', convertFn].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      instancesHere = [{ id: 'n1' }, { id: 'n2' }];
      usageAnswer = {
        files: [
          { rel: 'src/pages/about.astro', path: '/p/src/pages/about.astro', kind: 'page', count: 4 },
          { rel: 'src/components/Hero.astro', path: '/p/src/components/Hero.astro', kind: 'component', count: 1 },
        ],
        total: 5,
      };
      await render({ reason: 'Select an element on the canvas first.' });
      const countButton = () =>
        [...container.querySelectorAll<HTMLButtonElement>('.palette-instances')].find((b) => /2 instances/.test(b.textContent || ''));
      expect(!!countButton(), ['the count is a control, not just text', 'no button'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect([...container.querySelectorAll<HTMLButtonElement>('.palette-instances')].find((b) => /0 instances/.test(b.textContent || ''))?.disabled === true, ['and a component nothing uses has nothing to open', 'enabled with no instances'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await act(async () => {
        countButton()!.click();
        await new Promise((r) => setTimeout(r, 20));
      });
      const popup = () => document.querySelector<HTMLElement>('.instances-popup');
      expect(!!popup(), ['clicking it opens the list', 'no popup'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const rowText = () => [...popup()!.querySelectorAll('.instances-row')].map((r) => r.textContent!.trim());
      expect(rowText().slice(0, 2).every((t) => /Button/.test(t)), ['the instances on the open file come first, one row each', rowText().join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(rowText().some((t) => /about/.test(t) && /4/.test(t)) && rowText().some((t) => /Hero/.test(t)), ['then the other files, named and counted', rowText().join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(rowText().some((t) => t.startsWith('about')), ['a page reads as its route, not its path', rowText().join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await act(async () => {
        [...popup()!.querySelectorAll<HTMLElement>('.instances-row')].find((r) => /about/.test(r.textContent || ''))!.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(opened.join(',') === 'src/pages/about.astro', ['clicking a file opens it', opened.join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!popup(), ['and the popup gets out of the way', 'still open'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      opened.length = 0;
      await act(async () => {
        countButton()!.click();
        await new Promise((r) => setTimeout(r, 20));
      });
      await act(async () => {
        popup()!.querySelectorAll<HTMLElement>('.instances-row')[0].click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(opened.join(',') === 'node:n1', ['clicking an instance on this page selects it', opened.join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
        configurable: true,
        get(this: HTMLElement) {
          return this.classList?.contains('instances-popup') ? 200 : 0;
        },
      });
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get(this: HTMLElement) {
          return this.classList?.contains('instances-popup') ? 260 : 0;
        },
      });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
      const openAt = async (rect: { left: number; top: number; bottom: number }) => {
        const btn = countButton()!;
        btn.getBoundingClientRect = () => {
          const r: DOMRect = { x: rect.left, y: rect.top, width: 80, height: rect.bottom - rect.top, left: rect.left, top: rect.top, right: rect.left + 80, bottom: rect.bottom, toJSON: () => ({}) };
          return r;
        };
        await act(async () => {
          btn.click();
          await new Promise((r) => setTimeout(r, 20));
        });
        return popup();
      };
      const close = () =>
        act(async () => {
          popup()?.querySelector<HTMLElement>('.instances-head button')?.click();
          await new Promise((r) => setTimeout(r, 5));
        });

      usageAnswer = { files: [{ rel: 'src/pages/a.astro', path: '/p/a', kind: 'page', count: 1 }], total: 1 };
      await render({ reason: 'Select an element on the canvas first.' });

      const high = await openAt({ left: 20, top: 90, bottom: 103 });
      expect(high!.style.top === '109px', ['a row with room below opens below it', high!.style.top].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(high!.style.left === '20px', ['and lines up with the row', high!.style.left].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await close();

      const low = await openAt({ left: 20, top: 700, bottom: 713 });
      expect(low!.style.top === '494px', ['a row near the bottom opens directly above it instead', `${low!.style.top} — should end just above the row, not float away from it`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await close();

      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 0 });
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 0 });
      const blind = await openAt({ left: 20, top: 700, bottom: 713 });
      expect(blind!.style.top === '719px', ['with no viewport to speak of it stays on its row', blind!.style.top].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await close();
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });

      usageAnswer = { error: 'no such handler' };
      await render({ reason: 'Select an element on the canvas first.' });
      await act(async () => {
        countButton()!.click();
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(/couldn’t read the project/i.test(popup()?.textContent || ''), ['a failed look says it failed', popup()?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!/not used anywhere/i.test(popup()?.textContent || ''), ['and never that the component is unused', popup()?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await act(async () => {
        popup()!.querySelector<HTMLElement>('.instances-head button')!.click();
        await new Promise((r) => setTimeout(r, 10));
      });

      instancesHere = [];
      usageAnswer = { files: [], total: 0 };
      await render({ reason: 'Select an element on the canvas first.' });
      await act(async () => {
        countButton()!.click();
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(/not used anywhere/i.test(popup()?.textContent || ''), ['a component used nowhere says so', popup()?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await act(async () => {
        popup()!.querySelector<HTMLElement>('.instances-head button')!.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(!popup(), ['and it closes', 'still open'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await render({ name: 'Plain', label: '<div>', props: [] });
      await act(async () => {
        makeButton()!.click();
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(!document.querySelector('.modal .check-row'), ['markup that reads nothing is asked nothing', 'offered props for markup with none'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await act(async () => {
        [...document.querySelectorAll<HTMLButtonElement>('.modal-footer button')]
          .find((b) => /Cancel/.test(b.textContent || ''))!
          .click();
        await new Promise((r) => setTimeout(r, 5));
      });
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  }, 20_000);
});
