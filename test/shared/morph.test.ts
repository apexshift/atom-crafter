// @vitest-environment jsdom
// Patching the preview, next to a page whose own JS marks things.
// Ported from test/morph.js — Vitest jsdom, no React.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ts from 'typescript';
import { COMMENT, RELOAD_QUERY } from '../../shared/canvasProtocol.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
// Lift the patching functions from morphClient.ts without running the full script.
const morphSource = fs.readFileSync(path.join(ROOT, 'electron', 'morphClient.ts'), 'utf8');

// The lifted snippets are real TypeScript (typed params, a `DiffOp[]`
// return, an `interface`), so they have to be stripped before `new
// Function` — that only ever runs JS.
function transpile(src: string): string {
  return ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

type Patcher = {
  patchChildren: (live: Element, prev: Element, next: Element) => void;
  findLive: (live: Element, server: Element) => Element;
};
function makePatcher(doc: Document): Patcher {
  const start = morphSource.indexOf('const isAnchor =');
  const end = morphSource.indexOf('// A script that CHANGED, or one that is GONE');
  const result: unknown = new Function(
    'document',
    'COMMENT',
    `${transpile(morphSource.slice(start, end))}\nreturn { patchChildren, findLive };`,
  )(doc, COMMENT);
  if (typeof result !== 'object') throw new Error('expected object');
  if (result === null) throw new Error('expected non-null');
  return result as Patcher;
}

type ScriptItem = { src: string; type?: string };
type ScriptHelpers = {
  scriptSignature: (doc: Document) => string;
  isStyleModule: (src: string) => boolean;
  loadStyles: (doc: Document) => void;
  cssFromViteStyleModule: (js: string) => string | null;
  applyCompiledCss: (id: string, css: string) => void;
  addedScripts: (prev: Document, next: Document) => ScriptItem[] | null;
  runScripts: (scripts: ScriptItem[]) => void;
};
function makeScriptHelpers(doc: Document): ScriptHelpers {
  const sigStart = morphSource.indexOf("// A component's <style> is delivered as a MODULE");
  const sigEnd = morphSource.indexOf('function fetchDoc');
  const result: unknown = new Function(
    'document',
    'RELOAD_QUERY',
    `${transpile(morphSource.slice(sigStart, sigEnd))}\nreturn { scriptSignature, isStyleModule, loadStyles, cssFromViteStyleModule, applyCompiledCss, addedScripts, runScripts };`,
  )(doc, RELOAD_QUERY);
  if (typeof result !== 'object') throw new Error('expected object');
  if (result === null) throw new Error('expected non-null');
  return result as ScriptHelpers;
}

const { patchChildren, findLive } = makePatcher(document);

const tree = (html: string) => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};

const TABS = (labels: string[]) =>
  `\n  ${labels.map((l) => `<button class="tabs_link" type="button">${l}</button>`).join('\n  ')}\n`;

const LIVE_TABS = (labels: string[], active: number) =>
  `\n  ${labels
    .map((l, i) => `<button class="tabs_link${i === active ? ' is-active' : ''}" type="button" id="tab-${i}" role="tab">${l}</button>`)
    .join('\n  ')}\n`;

const patch = (live: Element, prev: Element, next: Element) => {
  try { patchChildren(live, prev, next); return null; }
  catch (err: unknown) { return err instanceof Error ? err.message : String(err); }
};

describe('morph — patching a page whose own JS marks things', () => {
  test('a tablist the page has marked up does not defeat the patch', () => {
    const prev = tree(TABS(['One', 'Two', 'Three']));
    const next = tree(TABS(['One', 'Two', 'Three']));
    const live = tree(LIVE_TABS(['One', 'Two', 'Three'], 0));
    const was = [...live.querySelectorAll('button')];
    const threw = patch(live, prev, next);
    expect(threw === null, ['a tablist the page has marked up does not defeat the patch', threw ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const now = [...live.querySelectorAll('button')];
    expect(now.length === 3 && now.every((b, i) => b === was[i]), 'the same three buttons are still there').toBe(true);
    expect(live.querySelectorAll('.is-active').length === 1 && now[0].classList.contains('is-active'), ['the open tab is still open', [...now].map((b) => b.className).join(' / ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(now.map((b) => b.id).join() === 'tab-0,tab-1,tab-2', ['and each one kept its id', now.map((b) => b.id).join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('an edit lands on the tab it was made to', () => {
    const prev = tree(TABS(['One', 'Two', 'Three']));
    const next = tree(TABS(['One', 'Renamed', 'Three']));
    const live = tree(LIVE_TABS(['One', 'Two', 'Three'], 0));
    const threw = patch(live, prev, next);
    expect(threw === null, ['the edit can be applied at all', threw ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const text = [...live.querySelectorAll('button')].map((b) => b.textContent);
    expect(text.join() === 'One,Renamed,Three', ['an edit lands on the tab it was made to', text.join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('every tab marked is fine too', () => {
    const prev = tree(TABS(['One', 'Two', 'Three']));
    const next = tree(TABS(['One', 'Two', 'Changed']));
    const live = tree(
      '\n  ' + ['One', 'Two', 'Three'].map((l) => `<button class="tabs_link is-seen" type="button">${l}</button>`).join('\n  ') + '\n'
    );
    const threw = patch(live, prev, next);
    expect(threw === null, ['a class on every sibling is fine too', threw ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect([...live.querySelectorAll('button')].map((b) => b.textContent).join() === 'One,Two,Changed', ['and the edit still lands last', [...live.querySelectorAll('button')].map((b) => b.textContent).join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('an inserted sibling does not stop the patch', () => {
    const prev = tree('<div class="real">a</div>');
    const next = tree('<div class="real">b</div>');
    const live = tree('<div class="injected">ad</div><div class="real">a</div>');
    expect(patch(live, prev, next) === null, 'an inserted sibling does not stop the patch').toBe(true);
    const divs = [...live.querySelectorAll('div')];
    expect(divs[0].textContent === 'ad', ['an inserted element is stepped over, not patched', divs[0].outerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(divs[1].textContent === 'b', ["and the server's own element is the one that changes", divs[1].outerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a classless server node does not match a classed live one', () => {
    const prev = tree('<span>a</span>');
    const next = tree('<span>b</span>');
    const live = tree('<span class="tooltip">tip</span><span>a</span>');
    expect(patch(live, prev, next) === null, 'an inserted span does not stop it either').toBe(true);
    const spans = [...live.querySelectorAll('span')];
    expect(spans[0].textContent === 'tip', ['a classless server node does not match a classed live one', spans[0].outerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(spans[1].textContent === 'b', ['it matches the classless one', spans[1].outerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a class the client removed does not force a reload', () => {
    const prev = tree('<p class="note">a</p>');
    const next = tree('<p class="note">b</p>');
    const live = tree('<p class="">a</p>');
    const threw = patch(live, prev, next);
    expect(threw === null, ['a class the client removed does not force a reload', threw ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(live.querySelector('p')!.textContent === 'b', ['the node is still patched', live.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('an id wins over a same-class sibling', () => {
    const prev = tree('<div id="keep" class="a">x</div>');
    const next = tree('<div id="keep" class="a">y</div>');
    const live = tree('<div class="a">decoy</div><div id="keep" class="a b">x</div>');
    expect(patch(live, prev, next) === null, 'a decoy does not stop the patch').toBe(true);
    expect(live.querySelector('#keep')!.textContent === 'y', ['an id wins over a same-class sibling', live.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(live.firstElementChild!.textContent === 'decoy', ['and the decoy is untouched', live.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('findLive: a live node that kept the server class matches', () => {
    const server = tree('<button class="tabs_link">x</button>').firstElementChild!;
    const live = tree('<button class="tabs_link is-active" id="tab-0">x</button>').firstElementChild!;
    expect(findLive(live, server) === live, 'a live node that kept the server class matches').toBe(true);
    const other = tree('<button class="something-else">x</button>').firstElementChild!;
    expect(findLive(other, server) === other, ['one that never had it is only a last resort', 'nothing else to match, so the same-tag fallback stands'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  describe('stylesheets are not scripts', () => {
    const head = (scripts: string) => {
      const d = document.implementation.createHTMLDocument('');
      d.head.innerHTML = scripts;
      return d;
    };
    const style = (name: string) => `<script type="module" src="/src/components/${name}.astro?astro&type=style&index=0&lang.css"></script>`;
    const script = (name: string) => `<script type="module" src="/src/components/${name}.astro?astro&type=script&index=0&lang.ts"></script>`;

    let helpers: ReturnType<typeof makeScriptHelpers>;
    beforeAll(() => { helpers = makeScriptHelpers(document); });

    test('isStyleModule recognises style modules', () => {
      expect(helpers.isStyleModule('/src/components/Card.astro?astro&type=style&index=0&lang.css'), 'an Astro style module is recognised').toBe(true);
      expect(helpers.isStyleModule('/src/styles/global.css'), 'and so is a plain stylesheet import').toBe(true);
      expect(!helpers.isStyleModule('/src/components/Nav.astro?astro&type=script&index=0&lang.ts'), 'a component script is not one').toBe(true);
      expect(!helpers.isStyleModule('/@vite/client'), 'and neither is the module runtime').toBe(true);
    });

    test('stylesheets do not force reload', () => {
      const before = head(style('Card') + script('Nav'));
      const withIcon = head(style('Card') + style('Icon') + script('Nav'));
      expect(helpers.scriptSignature(before) === helpers.scriptSignature(withIcon), ['a stylesheet appearing does not force a reload', `${JSON.stringify(helpers.scriptSignature(before))} vs ${JSON.stringify(helpers.scriptSignature(withIcon))}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const withoutCard = head(style('Icon') + script('Nav'));
      expect(helpers.scriptSignature(before) === helpers.scriptSignature(withoutCard), 'nor one disappearing').toBe(true);
    });

    test('a script appearing is something to run, not to reload for', () => {
      const before = head(style('Card') + script('Nav'));
      const withFooter = head(style('Card') + script('Nav') + script('Footer'));
      const added = helpers.addedScripts(before, withFooter);
      expect(Array.isArray(added), ['a script appearing is something to run, not to reload for', JSON.stringify(added)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      if (Array.isArray(added)) {
        expect(added.length === 1 && /Footer/.test(added[0].src), ['and it is the one that appeared', JSON.stringify(added)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
      const nothingNew = helpers.addedScripts(before, head(style('Card') + style('Icon') + script('Nav')));
      expect(Array.isArray(nothingNew) && nothingNew.length === 0, 'a rendering asking for nothing new adds nothing').toBe(true);
    });

    test('changed and removed scripts force reload', () => {
      const before = head(style('Card') + script('Nav'));
      const changed = head(style('Card') + '<script type="module">console.log(1)</script>');
      expect(helpers.addedScripts(before, changed) === null, 'a script whose code changed still reloads').toBe(true);
      const withoutNav = head(style('Card'));
      expect(helpers.addedScripts(before, withoutNav) === null, 'and so does one that went away').toBe(true);
      const withInline = head(style('Card') + script('Nav') + '<script>console.log(2)</script>');
      expect(helpers.addedScripts(before, withInline) === null, 'an inline arrival reloads too').toBe(true);
    });

    test('loadStyles adds a new style module without duplication', () => {
      const live = document;
      const withIcon = head(style('Card') + style('Icon') + script('Nav'));
      const wanted = '/src/components/Icon.astro?astro&type=style&index=0&lang.css';
      helpers.loadStyles(withIcon);
      const loaded = () => [...live.querySelectorAll('script[src]')].map((n) => n.getAttribute('src'));
      expect(loaded().includes(wanted), ['a stylesheet the page has just started using is loaded', loaded().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const count = loaded().length;
      helpers.loadStyles(withIcon);
      expect(loaded().length === count, ['and not loaded twice', `${loaded().length} vs ${count}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!loaded().some((src) => /type=script/.test(src ?? '')), ['a real script is never loaded this way', loaded().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('cssFromViteStyleModule reads compiled CSS from a Vite style module', () => {
      const js = [
        'import { updateStyle as __vite__updateStyle } from "/@vite/client";',
        'const __vite__id = "/src/components/MegaNav.astro?astro&type=style&index=0&lang.css";',
        'const __vite__css = ".mega-nav__bar[data-astro-cid-x]{background:red}";',
        '__vite__updateStyle(__vite__id, __vite__css);',
      ].join('\n');
      expect(helpers.cssFromViteStyleModule(js)).toBe(
        '.mega-nav__bar[data-astro-cid-x]{background:red}'
      );
    });

    test('applyCompiledCss patches the live Vite style tag', () => {
      const id = '/src/components/MegaNav.astro?astro&type=style&index=0&lang.css';
      const tag = document.createElement('style');
      tag.setAttribute('data-vite-dev-id', id);
      tag.textContent = '.mega-nav__bar{background:white}';
      document.head.appendChild(tag);
      helpers.applyCompiledCss(id, '.mega-nav__bar[data-astro-cid-x]{background:red}');
      expect(tag.textContent).toBe('.mega-nav__bar[data-astro-cid-x]{background:red}');
      tag.remove();
    });

    test('runScripts puts the module in the page without duplication', () => {
      const before = head(style('Card') + script('Nav'));
      const withFooter = head(style('Card') + script('Nav') + script('Footer'));
      const added = helpers.addedScripts(before, withFooter);
      const ran = () => [...document.querySelectorAll('script[src*="Footer"]')];
      helpers.runScripts(Array.isArray(added) ? added : []);
      expect(ran().length === 1, ['the module the variant needs is put in the page', `${ran().length} tags`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      helpers.runScripts(Array.isArray(added) ? added : []);
      expect(ran().length === 1, ['and not put there twice', `${ran().length} tags`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });
});
