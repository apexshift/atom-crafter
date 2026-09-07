// @vitest-environment node
// The two classes the canvas puts on the page.
// Ported from test/opened-class.js — requires preload.js via CJS, Node env.

import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const Module = require('module') as typeof import('module') & { prototype: { require: (...args: any[]) => any } };
const { JSDOM } = require('jsdom') as typeof import('jsdom');
const PRELOAD = path.join(__dirname, '..', 'electron', 'preload.js');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const marked = (p: string, html: string) => `<!--avb-s:${p}-->${html}<!--avb-e:${p}-->`;

const HTML = `<!doctype html><body>
  <ul>
    ${marked('0.1', '<article class="card">one</article>')}
    ${marked('0.1', '<article class="card">two</article>')}
    ${marked('0.1', '<article class="card">three</article>')}
  </ul>
  ${marked('0.2', '<div class="promo">promo</div>')}
  ${marked('0.3', '<h2 class="pair-head">head</h2><p class="pair-body">body</p>')}
  ${marked('0.4', '<div class="widget">widget</div><script>var x = 1</script>')}
  <section>
    <details data-avb-p="src/components/AccordionItem.astro|0.0.0 0.5.0" class="accordion_item">first</details>
    <details data-avb-p="src/components/AccordionItem.astro|0.0.0 0.5.1" class="accordion_item">second</details>
  </section>
  <ul>
    <li data-avb-p="src/components/Row.astro|0.0.0 0.6.0" class="row">a</li>
    <li data-avb-p="src/components/Row.astro|0.0.0 0.6.0" class="row">b</li>
    <li data-avb-p="src/components/Row.astro|0.0.0 0.6.0" class="row">c</li>
  </ul>
</body>`;

function makeFrame(url: string) {
  const dom = new JSDOM(HTML, { url, pretendToBeVisual: true });
  const { window } = dom;
  const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
  let top = 0;
  (window.Element.prototype as any).getBoundingClientRect = function () {
    if (['SCRIPT', 'STYLE', 'TEMPLATE', 'LINK', 'META', 'TITLE', 'HEAD'].includes((this as Element).tagName)) return NO_BOX;
    const y = (top += 50);
    return { x: 0, y, width: 200, height: 40, left: 0, top: y, right: 200, bottom: y + 40 };
  };
  (window.Range.prototype as any).getBoundingClientRect = () => NO_BOX;

  (global as any).window = window;
  (global as any).document = window.document;
  (global as any).location = window.location;
  Object.defineProperty(global, 'navigator', { value: window.navigator, writable: true, configurable: true });
  (global as any).MutationObserver = window.MutationObserver;
  (global as any).Element = window.Element;
  (global as any).Node = window.Node;
  (global as any).MouseEvent = window.MouseEvent;
  (global as any).requestAnimationFrame = window.requestAnimationFrame.bind(window);

  const sent: any[] = [];
  (window as any).parent = { postMessage: (m: any) => sent.push(m) };

  const electron = {
    contextBridge: { exposeInMainWorld: () => {} },
    ipcRenderer: { on: () => {}, send: () => {}, invoke: async () => {} },
    webUtils: {},
  };
  const realRequire = Module.prototype.require;
  Module.prototype.require = function (id: string) {
    return id === 'electron' ? electron : realRequire.apply(this, arguments as any);
  };
  (process as any).isMainFrame = false;
  delete require.cache[require.resolve(PRELOAD)];
  require(PRELOAD);
  Module.prototype.require = realRequire;

  const markedOnLoad = window.document.documentElement.className;

  const track = (focus: string, focusOcc = 0) => {
    const ev = new (window.MessageEvent as any)('message', {
      data: { type: 'avb:track', paths: ['0.1', '0.2', '0.3', '0.4', '0.5.0', '0.5.1', '0.6.0'], scope: '', focus, focusOcc },
    });
    Object.defineProperty(ev, 'source', { value: (window as any).parent });
    window.dispatchEvent(ev);
  };
  const opened = () => [...window.document.querySelectorAll('.stacki-opened')].map((el) => el.textContent);
  return { window: window as any, sent, track, opened, markedOnLoad, doc: window.document };
}

describe('opened-class — the instance you opened, the frame you are in', () => {
  let canvas: ReturnType<typeof makeFrame>;
  let preview: ReturnType<typeof makeFrame>;

  beforeAll(async () => {
    canvas = makeFrame('http://localhost:4321/#avb-design');
    await new Promise((r) => setTimeout(r, 50));
  });

  describe('canvas frame', () => {
    test('says so on <html>', () => {
      check('the canvas frame says so on <html>', canvas.doc.documentElement.classList.contains('stacki-designer'), canvas.doc.documentElement.className);
      check('and does not also claim to be the preview', !canvas.doc.documentElement.classList.contains('stacki-preview'));
      check('from the moment the script runs', canvas.markedOnLoad.includes('stacki-designer'), JSON.stringify(canvas.markedOnLoad));
    });

    test('marks the opened copy', () => {
      canvas.track('0.1', 1);
      check('the copy that was opened is marked', canvas.opened().join() === 'two', canvas.opened().join());
      canvas.track('0.1', 0);
      check('opening another copy moves the mark', canvas.opened().join() === 'one', canvas.opened().join());
      canvas.track('0.1', 2);
      check('and the last one is reachable too', canvas.opened().join() === 'three', canvas.opened().join());
    });

    test('a component with two roots marks both', () => {
      canvas.track('0.3', 0);
      check('a component with two roots marks both', canvas.opened().join() === 'head,body', canvas.opened().join());
    });

    test('a conditional root addressed by attribute', () => {
      canvas.track('0.5.0', 0);
      check('an instance addressed by attribute is marked', canvas.opened().join() === 'first', canvas.opened().join());
      canvas.track('0.5.1', 0);
      check('and its neighbour is a different one', canvas.opened().join() === 'second', canvas.opened().join());
    });

    test('a conditional root inside a loop marks the copy', () => {
      canvas.track('0.6.0', 1);
      check('a conditional root inside a loop marks the copy that was opened', canvas.opened().join() === 'b', canvas.opened().join());
      canvas.track('0.6.0', 2);
      check('and the next copy along', canvas.opened().join() === 'c', canvas.opened().join());
      check('one copy at a time', canvas.opened().length === 1, canvas.opened().join());
    });

    test('the script in a component is not marked', () => {
      canvas.track('0.4', 0);
      check('the script in a component is not marked', canvas.opened().join() === 'widget', canvas.opened().join());
    });

    test('painting the same instance again writes nothing', () => {
      canvas.track('0.1', 1);
      const watch = new canvas.window.MutationObserver(() => {});
      watch.observe(canvas.doc.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'] });
      canvas.track('0.1', 1);
      const wrote = watch.takeRecords();
      watch.disconnect();
      check('painting the same instance again writes nothing', wrote.length === 0, `${wrote.length} class writes`);
    });

    test('backing out takes the mark off', () => {
      canvas.track('', 0);
      check('backing out takes the mark off', canvas.opened().length === 0, canvas.opened().join());
    });

    test('reported classes exclude the stacki-opened class', () => {
      canvas.track('0.1', 1);
      const classesFor = (p: string) => {
        const rects = canvas.sent.filter((m: any) => m.type === 'avb:rects').pop();
        const list = (rects?.classes || {})[p];
        return list ? list.flat() : [];
      };
      check('the marked element still reports its own class', classesFor('0.1').includes('card'), JSON.stringify(classesFor('0.1')));
      check('and not the one the canvas put there', !classesFor('0.1').includes('stacki-opened'), JSON.stringify(classesFor('0.1')));
      const nodeClasses = canvas.sent.filter((m: any) => m.type === 'avb:node-classes').pop();
      check('nor in the classes the navigator reads', !JSON.stringify(nodeClasses?.classes || {}).includes('stacki-'), JSON.stringify(nodeClasses?.classes || {}));
    });
  });

  describe('preview frame', () => {
    beforeAll(async () => {
      preview = makeFrame('http://localhost:4321/');
      await new Promise((r) => setTimeout(r, 50));
    });

    test('says preview on <html>', () => {
      check('the preview frame says so on <html>', preview.doc.documentElement.classList.contains('stacki-preview'), preview.doc.documentElement.className);
      check('and not that it is the designer', !preview.doc.documentElement.classList.contains('stacki-designer'), preview.doc.documentElement.className);
      check('as immediately as the canvas does', preview.markedOnLoad.includes('stacki-preview'), JSON.stringify(preview.markedOnLoad));
      check('nothing is opened in a frame that is only being browsed', preview.doc.querySelectorAll('.stacki-opened').length === 0);
    });
  });

  describe('source checks', () => {
    test('classes named in one place and filtered', () => {
      const source = fs.readFileSync(PRELOAD, 'utf8');
      check('the classes the canvas adds are named in one place', /const STACKI_CLASSES = new Set\(\[/.test(source), 'a second list of them will drift from the first');
      const raw = source.split('\n').filter((l) => /\[\.\.\.\w+\.classList\]/.test(l));
      check('and every reported class list is filtered through it', raw.length === 1 && /ownClasses/.test(raw[0]), raw.join('\n    '));
    });

    test('marked instance uses the same narrowing logic', () => {
      const source = fs.readFileSync(PRELOAD, 'utf8');
      const roots = source.slice(source.indexOf('const openedRoots'), source.indexOf('let openedEls'));
      check('the marked instance is the one the rest of the canvas narrows to', /focusRoots\(\)/.test(roots), 'openedRoots works the instance out for itself');
      const focus = source.slice(source.indexOf('const focusRoots'), source.indexOf('const inFocus'));
      check('an instance with no marker pair counts copies the way the click does', /taggedPlaces\(focusPath\)/.test(focus) && /places\[focusOcc\]/.test(focus), focus);
    });
  });
});
