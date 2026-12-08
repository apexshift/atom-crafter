// Unlinking a component instance back into the markup it stood for.
import { unlinkComponent } from '../../src/page/unlinkComponent.ts';
import type { PageModel } from '../../src/page/pageModel.ts';
import type { PageImport, PageModel as WrittenModel } from '../../shared/domain/pageModel.ts';
import { childrenOf, type Node } from '../../shared/domain/pageNode.ts';
import { parsePage } from '../../engine/astro/parsePage.ts';
import { serializePage } from '../../engine/astro/print.ts';

function pageModel(source: string) {
  const parsed = parsePage(source);
  if (!parsed.editable) throw new Error(parsed.reason);
  return parsed.model;
}

function writtenModel(model: PageModel): WrittenModel {
  if (!('nodes' in model)) throw new Error('expected model');
  return model as WrittenModel;
}

function hostModel(model: WrittenModel): PageModel {
  if (!('nodes' in model)) throw new Error('expected model');
  return model as PageModel;
}
const COMPONENT = `---
import Icon from './Icon.astro';
interface Props { title: string; href?: string }
const { title, href = '/x', ...rest } = Astro.props;
const label = title.toUpperCase();
---
<a class="btn" href={href} {...rest}>
  <Icon name="arrow" />
  <span>{label}</span>
  <slot />
  <slot name="foot">fallback</slot>
</a>
<style>
  .btn { color: red; }
</style>
<script>
  console.log('hi');
</script>
`;

const PAGE = `---
import Button from '../components/Button.astro';
const t = 'Hello';
---
<main>
  <Button title="Go" href={t} data-x="1"><b>inner</b><i slot="foot">f</i></Button>
</main>
`;

const run = (page: string, comp: string, name: string, imports?: PageImport[]) => {
  const pm = pageModel(page);
  const cm = pageModel(comp);
  const id = (function find(list: Node[]): string | null {
    for (const n of list) {
      if (n.kind === 'component' && n.name === name) return n.id;
      const kids = childrenOf(n);
      if (!Array.isArray(kids)) continue;
      const found = find(kids);
      if (found) return found;
    }
    return null;
  })(pm.nodes);
  if (!id) throw new Error('instance not found');
  const result = unlinkComponent(hostModel(pm), { instanceId: id, component: hostModel(cm), imports });
  return { ...result, text: serializePage(writtenModel(result.model)) };
};

describe('unlink component', () => {
  const r = run(PAGE, COMPONENT, 'Button', [{ name: 'Icon', path: '../components/Icon.astro', quote: "'" }]);

  test('the markup takes the place of the instance', () => {
    expect(r.error).toBeUndefined();
    expect(r.text).toMatch(/<a class="btn"/);
    expect(r.text).not.toMatch(/<Button/);
  });

  test('props are worked in: literals stay literal, expressions carry across', () => {
    expect(r.text).toMatch(/href=\{t\}/);
    expect(r.text).not.toMatch(/\{title\}/);
  });

  test('rest props spread as attributes', () => {
    expect(r.text).toMatch(/data-x="1"/);
  });

  test('the component’s own computed values move, with props substituted', () => {
    expect(r.text).toMatch(/const label = "Go"\.toUpperCase\(\);/);
    expect(r.text).not.toMatch(/interface Props|Astro\.props/);
  });

  test('slots are filled: default, named (attribute removed), and fallback when empty', () => {
    expect(r.text).toMatch(/<b>inner<\/b>/);
    expect(r.text).toMatch(/<i>f<\/i>/);
    expect(r.text).not.toMatch(/slot="foot"|<slot/);
    const empty = run(
      PAGE.replace(/<Button[\s\S]*<\/Button>/, '<Button title="Go" />'),
      COMPONENT,
      'Button',
      [{ name: 'Icon', path: '../components/Icon.astro', quote: "'" }]
    );
    expect(empty.text).toMatch(/fallback/);
  });

  test('style and script blocks and needed imports move to the page; the old import goes', () => {
    expect(r.text).toMatch(/<style>[\s\S]*\.btn \{ color: red; \}[\s\S]*<\/style>/);
    expect(r.text).toMatch(/<script>[\s\S]*console\.log\('hi'\)[\s\S]*<\/script>/);
    expect(r.text).toMatch(/import Icon from '\.\.\/components\/Icon\.astro'/);
    expect(r.text).not.toMatch(/import Button/);
  });

  test('a name the page already uses is not clobbered', () => {
    const clash = run(
      PAGE.replace("const t = 'Hello';", "const t = 'Hello';\nconst label = 'mine';"),
      COMPONENT,
      'Button',
      [{ name: 'Icon', path: '../components/Icon.astro', quote: "'" }]
    );
    expect(clash.text).toMatch(/const label = 'mine';/);
    expect(clash.text).toMatch(/const label2 = "Go"\.toUpperCase\(\);/);
    expect(clash.text).toMatch(/<span>\{label2\}<\/span>/);
  });

  test('a default fills in for a prop the instance did not pass', () => {
    const d = run(PAGE.replace(' href={t}', ''), COMPONENT, 'Button', []);
    expect(d.text).toMatch(/href="\/x"/);
  });

  test('the import stays while another instance still uses it', () => {
    const two = run(
      PAGE.replace('</main>', '<Button title="Two" /></main>'),
      COMPONENT,
      'Button',
      []
    );
    expect(two.text).toMatch(/import Button/);
  });

  test('only components can be unlinked', () => {
    const pm = pageModel(PAGE);
    const root = pm.nodes[0];
    if (!root) throw new Error('expected a node');
    const res = unlinkComponent(hostModel(pm), { instanceId: root.id, component: hostModel(pageModel(COMPONENT)) });
    expect(res.error).toMatch(/component/i);
    expect(res.model).toBe(pm);
  });

  test('a layout unlinks to its own page structure around the page content', () => {
    const layout = `---
const { title } = Astro.props;
---
<html><head><title>{title}</title><slot name="head" /></head><body><slot /></body></html>
`;
    const page = `---
import Layout from '../layouts/Base.astro';
---
<Layout title="Home"><h1>Hi</h1></Layout>
`;
    const out = run(page, layout, 'Layout', []);
    expect(out.text).toMatch(/<html>[\s\S]*<title>Home<\/title>|<title>"Home"<\/title>|<title>\{"Home"\}<\/title>/);
    expect(out.text).toMatch(/<body><h1>Hi<\/h1><\/body>|<body>[\s\S]*<h1>Hi<\/h1>[\s\S]*<\/body>/);
    expect(out.text).not.toMatch(/import Layout/);
  });
});
