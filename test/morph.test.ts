// Patching the preview, next to a page whose own JS marks things.
// Ported from test/morph.js — uses jsdom for DOM helpers, no React.

import { JSDOM } from 'jsdom';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

// Lift the patching functions from morphClient.js without running the full script.
const morphSource = fs.readFileSync(path.join(ROOT, 'electron', 'morphClient.js'), 'utf8');

function makePatcher(doc: Document) {
  const start = morphSource.indexOf('const isAnchor =');
  const end = morphSource.indexOf('// A script that CHANGED, or one that is GONE');
  return new Function('document', `${morphSource.slice(start, end)}\nreturn { patchChildren, findLive };`)(doc) as {
    patchChildren: (live: Element, prev: Element, next: Element) => void;
    findLive: (live: Element, server: Element) => Element;
  };
}

function makeScriptHelpers(doc: Document) {
  const sigStart = morphSource.indexOf("// A component's <style> is delivered as a MODULE");
  const sigEnd = morphSource.indexOf('function fetchDoc');
  return new Function(
    'document',
    `${morphSource.slice(sigStart, sigEnd)}\nreturn { scriptSignature, isStyleModule, loadStyles, addedScripts, runScripts };`
  )(doc) as {
    scriptSignature: (doc: Document) => string;
    isStyleModule: (src: string) => boolean;
    loadStyles: (doc: Document) => void;
    addedScripts: (prev: Document, next: Document) => any[] | null;
    runScripts: (scripts: any[]) => void;
  };
}

const dom = new JSDOM('<!doctype html><body></body>');
const { patchChildren, findLive } = makePatcher(dom.window.document);

const tree = (html: string) => {
  const el = dom.window.document.createElement('div');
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
  catch (err: any) { return err.message; }
};

describe('morph — patching a page whose own JS marks things', () => {
  test('a tablist the page has marked up does not defeat the patch', () => {
    const prev = tree(TABS(['One', 'Two', 'Three']));
    const next = tree(TABS(['One', 'Two', 'Three']));
    const live = tree(LIVE_TABS(['One', 'Two', 'Three'], 0));
    const was = [...live.querySelectorAll('button')];
    const threw = patch(live, prev, next);
    check('a tablist the page has marked up does not defeat the patch', threw === null, threw ?? undefined);
    const now = [...live.querySelectorAll('button')];
    check('the same three buttons are still there', now.length === 3 && now.every((b, i) => b === was[i]));
    check('the open tab is still open', live.querySelectorAll('.is-active').length === 1 && now[0].classList.contains('is-active'), [...now].map((b) => b.className).join(' / '));
    check('and each one kept its id', now.map((b) => b.id).join() === 'tab-0,tab-1,tab-2', now.map((b) => b.id).join());
  });

  test('an edit lands on the tab it was made to', () => {
    const prev = tree(TABS(['One', 'Two', 'Three']));
    const next = tree(TABS(['One', 'Renamed', 'Three']));
    const live = tree(LIVE_TABS(['One', 'Two', 'Three'], 0));
    const threw = patch(live, prev, next);
    check('the edit can be applied at all', threw === null, threw ?? undefined);
    const text = [...live.querySelectorAll('button')].map((b) => b.textContent);
    check('an edit lands on the tab it was made to', text.join() === 'One,Renamed,Three', text.join());
  });

  test('every tab marked is fine too', () => {
    const prev = tree(TABS(['One', 'Two', 'Three']));
    const next = tree(TABS(['One', 'Two', 'Changed']));
    const live = tree(
      '\n  ' + ['One', 'Two', 'Three'].map((l) => `<button class="tabs_link is-seen" type="button">${l}</button>`).join('\n  ') + '\n'
    );
    const threw = patch(live, prev, next);
    check('a class on every sibling is fine too', threw === null, threw ?? undefined);
    check('and the edit still lands last', [...live.querySelectorAll('button')].map((b) => b.textContent).join() === 'One,Two,Changed', [...live.querySelectorAll('button')].map((b) => b.textContent).join());
  });

  test('an inserted sibling does not stop the patch', () => {
    const prev = tree('<div class="real">a</div>');
    const next = tree('<div class="real">b</div>');
    const live = tree('<div class="injected">ad</div><div class="real">a</div>');
    check('an inserted sibling does not stop the patch', patch(live, prev, next) === null);
    const divs = [...live.querySelectorAll('div')];
    check('an inserted element is stepped over, not patched', divs[0].textContent === 'ad', divs[0].outerHTML);
    check("and the server's own element is the one that changes", divs[1].textContent === 'b', divs[1].outerHTML);
  });

  test('a classless server node does not match a classed live one', () => {
    const prev = tree('<span>a</span>');
    const next = tree('<span>b</span>');
    const live = tree('<span class="tooltip">tip</span><span>a</span>');
    check('an inserted span does not stop it either', patch(live, prev, next) === null);
    const spans = [...live.querySelectorAll('span')];
    check('a classless server node does not match a classed live one', spans[0].textContent === 'tip', spans[0].outerHTML);
    check('it matches the classless one', spans[1].textContent === 'b', spans[1].outerHTML);
  });

  test('a class the client removed does not force a reload', () => {
    const prev = tree('<p class="note">a</p>');
    const next = tree('<p class="note">b</p>');
    const live = tree('<p class="">a</p>');
    const threw = patch(live, prev, next);
    check('a class the client removed does not force a reload', threw === null, threw ?? undefined);
    check('the node is still patched', live.querySelector('p')!.textContent === 'b', live.innerHTML);
  });

  test('an id wins over a same-class sibling', () => {
    const prev = tree('<div id="keep" class="a">x</div>');
    const next = tree('<div id="keep" class="a">y</div>');
    const live = tree('<div class="a">decoy</div><div id="keep" class="a b">x</div>');
    check('a decoy does not stop the patch', patch(live, prev, next) === null);
    check('an id wins over a same-class sibling', live.querySelector('#keep')!.textContent === 'y', live.innerHTML);
    check('and the decoy is untouched', live.firstElementChild!.textContent === 'decoy', live.innerHTML);
  });

  test('findLive: a live node that kept the server class matches', () => {
    const server = tree('<button class="tabs_link">x</button>').firstElementChild!;
    const live = tree('<button class="tabs_link is-active" id="tab-0">x</button>').firstElementChild!;
    check('a live node that kept the server class matches', findLive(live, server) === live);
    const other = tree('<button class="something-else">x</button>').firstElementChild!;
    check('one that never had it is only a last resort', findLive(other, server) === other, 'nothing else to match, so the same-tag fallback stands');
  });

  describe('stylesheets are not scripts', () => {
    const head = (scripts: string) => new JSDOM(`<!doctype html><html><head>${scripts}</head><body></body></html>`).window.document as Document;
    const style = (name: string) => `<script type="module" src="/src/components/${name}.astro?astro&type=style&index=0&lang.css"></script>`;
    const script = (name: string) => `<script type="module" src="/src/components/${name}.astro?astro&type=script&index=0&lang.ts"></script>`;

    let helpers: ReturnType<typeof makeScriptHelpers>;
    beforeAll(() => { helpers = makeScriptHelpers(dom.window.document); });

    test('isStyleModule recognises style modules', () => {
      check('an Astro style module is recognised', helpers.isStyleModule('/src/components/Card.astro?astro&type=style&index=0&lang.css'));
      check('and so is a plain stylesheet import', helpers.isStyleModule('/src/styles/global.css'));
      check('a component script is not one', !helpers.isStyleModule('/src/components/Nav.astro?astro&type=script&index=0&lang.ts'));
      check('and neither is the module runtime', !helpers.isStyleModule('/@vite/client'));
    });

    test('stylesheets do not force reload', () => {
      const before = head(style('Card') + script('Nav'));
      const withIcon = head(style('Card') + style('Icon') + script('Nav'));
      check('a stylesheet appearing does not force a reload', helpers.scriptSignature(before) === helpers.scriptSignature(withIcon), `${JSON.stringify(helpers.scriptSignature(before))} vs ${JSON.stringify(helpers.scriptSignature(withIcon))}`);
      const withoutCard = head(style('Icon') + script('Nav'));
      check('nor one disappearing', helpers.scriptSignature(before) === helpers.scriptSignature(withoutCard));
    });

    test('a script appearing is something to run, not to reload for', () => {
      const before = head(style('Card') + script('Nav'));
      const withFooter = head(style('Card') + script('Nav') + script('Footer'));
      const added = helpers.addedScripts(before, withFooter);
      check('a script appearing is something to run, not to reload for', Array.isArray(added), JSON.stringify(added));
      check('and it is the one that appeared', (added as any[])?.length === 1 && /Footer/.test((added as any[])[0].src), JSON.stringify(added));
      check('a rendering asking for nothing new adds nothing', (helpers.addedScripts(before, head(style('Card') + style('Icon') + script('Nav'))) as any[])?.length === 0);
    });

    test('changed and removed scripts force reload', () => {
      const before = head(style('Card') + script('Nav'));
      const changed = head(style('Card') + '<script type="module">console.log(1)</script>');
      check('a script whose code changed still reloads', helpers.addedScripts(before, changed) === null);
      const withoutNav = head(style('Card'));
      check('and so does one that went away', helpers.addedScripts(before, withoutNav) === null);
      const withInline = head(style('Card') + script('Nav') + '<script>console.log(2)</script>');
      check('an inline arrival reloads too', helpers.addedScripts(before, withInline) === null);
    });

    test('loadStyles adds a new style module without duplication', () => {
      const live = dom.window.document;
      const withIcon = head(style('Card') + style('Icon') + script('Nav'));
      const wanted = '/src/components/Icon.astro?astro&type=style&index=0&lang.css';
      helpers.loadStyles(withIcon);
      const loaded = () => [...live.querySelectorAll('script[src]')].map((n) => n.getAttribute('src'));
      check('a stylesheet the page has just started using is loaded', loaded().includes(wanted), loaded().join('|'));
      const count = loaded().length;
      helpers.loadStyles(withIcon);
      check('and not loaded twice', loaded().length === count, `${loaded().length} vs ${count}`);
      check('a real script is never loaded this way', !loaded().some((src) => /type=script/.test(src ?? '')), loaded().join('|'));
    });

    test('runScripts puts the module in the page without duplication', () => {
      const before = head(style('Card') + script('Nav'));
      const withFooter = head(style('Card') + script('Nav') + script('Footer'));
      const added = helpers.addedScripts(before, withFooter);
      const ran = () => [...dom.window.document.querySelectorAll('script[src*="Footer"]')];
      helpers.runScripts(Array.isArray(added) ? added : []);
      check('the module the variant needs is put in the page', ran().length === 1, `${ran().length} tags`);
      helpers.runScripts(Array.isArray(added) ? added : []);
      check('and not put there twice', ran().length === 1, `${ran().length} tags`);
    });
  });
});
