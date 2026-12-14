// @vitest-environment jsdom
// The two classes the canvas puts on the page.
// Ported from test/opened-class.js

import fs from 'fs';
import path from 'path';
import { designHash, iframeWindow, loadPreload, canvasEngineSource, CANVAS_DIR, type CanvasMessage } from '../loadPreload.ts';
const marked = (p: string, html: string) => `<!--atom-start:${p}-->${html}<!--atom-end:${p}-->`;

const BODY = `
  <ul>
    ${marked('0.1', '<article class="card">one</article>')}
    ${marked('0.1', '<article class="card">two</article>')}
    ${marked('0.1', '<article class="card">three</article>')}
  </ul>
  ${marked('0.2', '<div class="promo">promo</div>')}
  ${marked('0.3', '<h2 class="pair-head">head</h2><p class="pair-body">body</p>')}
  ${marked('0.4', '<div class="widget">widget</div><script>var x = 1</script>')}
  <section>
    <details data-atom-path="src/components/AccordionItem.astro|0.0.0 0.5.0" class="accordion_item">first</details>
    <details data-atom-path="src/components/AccordionItem.astro|0.0.0 0.5.1" class="accordion_item">second</details>
  </section>
  <ul>
    <li data-atom-path="src/components/Row.astro|0.0.0 0.6.0" class="row">a</li>
    <li data-atom-path="src/components/Row.astro|0.0.0 0.6.0" class="row">b</li>
    <li data-atom-path="src/components/Row.astro|0.0.0 0.6.0" class="row">c</li>
  </ul>
  ${marked('0.7', '<span>bare</span>')}
`;

function stubSteppingRects(win: Window) {
  const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
  let top = 0;
  Object.defineProperty(win.Element.prototype, 'getBoundingClientRect', { configurable: true, value: function (this: Element) {
    if (['SCRIPT', 'STYLE', 'TEMPLATE', 'LINK', 'META', 'TITLE', 'HEAD'].includes(this.tagName)) return { ...NO_BOX };
    const y = (top += 50);
    return { x: 0, y, width: 200, height: 40, left: 0, top: y, right: 200, bottom: y + 40 };
  } });
  Object.defineProperty(win.Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => ({ ...NO_BOX }) });
}

function bindFrame(win: Window, loaded: ReturnType<typeof loadPreload>, markedOnLoad: string) {
  const track = (focus: string, focusOcc = 0) => {
    loaded.post({
      type: 'atom:track',
      paths: ['0.1', '0.2', '0.3', '0.4', '0.5.0', '0.5.1', '0.6.0'],
      scope: '',
      focus,
      focusOcc,
    });
  };
  const opened = () => [...win.document.querySelectorAll('.atomcrafter-opened')].map((el) => el.textContent);
  return { window: win, sent: loaded.sent, track, opened, markedOnLoad, doc: win.document };
}

describe('opened-class — the instance you opened, the frame you are in', () => {
  let canvas: ReturnType<typeof bindFrame>;
  let preview: ReturnType<typeof bindFrame>;

  beforeAll(async () => {
    designHash();
    document.body.innerHTML = BODY;
    stubSteppingRects(window);
    const loaded = loadPreload(window);
    canvas = bindFrame(window, loaded, document.documentElement.className);
    await new Promise((r) => setTimeout(r, 50));
  });

  describe('canvas frame', () => {
    test('says so on <html>', () => {
      expect(canvas.doc.documentElement.classList.contains('atomcrafter-designer'), ['the canvas frame says so on <html>', canvas.doc.documentElement.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!canvas.doc.documentElement.classList.contains('atomcrafter-preview'), 'and does not also claim to be the preview').toBe(true);
      expect(canvas.markedOnLoad.includes('atomcrafter-designer'), ['from the moment the script runs', JSON.stringify(canvas.markedOnLoad)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('marks the opened copy', () => {
      canvas.track('0.1', 1);
      expect(canvas.opened().join() === 'two', ['the copy that was opened is marked', canvas.opened().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      canvas.track('0.1', 0);
      expect(canvas.opened().join() === 'one', ['opening another copy moves the mark', canvas.opened().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      canvas.track('0.1', 2);
      expect(canvas.opened().join() === 'three', ['and the last one is reachable too', canvas.opened().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a component with two roots marks both', () => {
      canvas.track('0.3', 0);
      expect(canvas.opened().join() === 'head,body', ['a component with two roots marks both', canvas.opened().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a conditional root addressed by attribute', () => {
      canvas.track('0.5.0', 0);
      expect(canvas.opened().join() === 'first', ['an instance addressed by attribute is marked', canvas.opened().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      canvas.track('0.5.1', 0);
      expect(canvas.opened().join() === 'second', ['and its neighbour is a different one', canvas.opened().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a conditional root inside a loop marks the copy', () => {
      canvas.track('0.6.0', 1);
      expect(canvas.opened().join() === 'b', ['a conditional root inside a loop marks the copy that was opened', canvas.opened().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      canvas.track('0.6.0', 2);
      expect(canvas.opened().join() === 'c', ['and the next copy along', canvas.opened().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(canvas.opened().length === 1, ['one copy at a time', canvas.opened().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('the script in a component is not marked', () => {
      canvas.track('0.4', 0);
      expect(canvas.opened().join() === 'widget', ['the script in a component is not marked', canvas.opened().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('painting the same instance again writes nothing', () => {
      canvas.track('0.1', 1);
      const watch = new canvas.window.MutationObserver(() => {});
      watch.observe(canvas.doc.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'] });
      canvas.track('0.1', 1);
      const wrote = watch.takeRecords();
      watch.disconnect();
      expect(wrote.length === 0, ['painting the same instance again writes nothing', `${wrote.length} class writes`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('backing out takes the mark off', () => {
      canvas.track('', 0);
      expect(canvas.opened().length === 0, ['backing out takes the mark off', canvas.opened().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('reported classes exclude the atomcrafter-opened class', () => {
      canvas.track('0.1', 1);
      const classesFor = (p: string) => {
        const rects = canvas.sent.filter((m: CanvasMessage) => m.type === 'atom:rects').pop();
        const list = (rects?.classes || {})[p];
        return list ? list.flat() : [];
      };
      expect(classesFor('0.1').includes('card'), ['the marked element still reports its own class', JSON.stringify(classesFor('0.1'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!classesFor('0.1').includes('atomcrafter-opened'), ['and not the one the canvas put there', JSON.stringify(classesFor('0.1'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const nodeClasses = canvas.sent.filter((m: CanvasMessage) => m.type === 'atom:node-classes').pop();
      expect(!JSON.stringify(nodeClasses?.classes || {}).includes('atomcrafter-'), ['nor in the classes the structure reads', JSON.stringify(nodeClasses?.classes || {})].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('the class report names the tag each node rendered, classes or not', () => {
      canvas.track('0.1', 0);
      const report = canvas.sent.filter((m: CanvasMessage) => m.type === 'atom:node-classes').pop();
      expect(report?.tags).toMatchObject({ '0.1': 'article', '0.2': 'div', '0.3': 'h2', '0.4': 'div', '0.7': 'span' });
      expect(report?.classes?.['0.7']).toBeUndefined();
    });
  });

  describe('preview frame', () => {
    beforeAll(async () => {
      const iframeWin = iframeWindow(`<body>${BODY}</body>`, 'http://localhost:4321/');
      stubSteppingRects(iframeWin);
      const loaded = loadPreload(iframeWin);
      preview = bindFrame(iframeWin, loaded, iframeWin.document.documentElement.className);
      loaded.restore();
      await new Promise((r) => setTimeout(r, 50));
    });

    test('says preview on <html>', () => {
      expect(preview.doc.documentElement.classList.contains('atomcrafter-preview'), ['the preview frame says so on <html>', preview.doc.documentElement.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!preview.doc.documentElement.classList.contains('atomcrafter-designer'), ['and not that it is the designer', preview.doc.documentElement.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(preview.markedOnLoad.includes('atomcrafter-preview'), ['as immediately as the canvas does', JSON.stringify(preview.markedOnLoad)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(preview.doc.querySelectorAll('.atomcrafter-opened').length === 0, 'nothing is opened in a frame that is only being browsed').toBe(true);
    });
  });

  describe('source checks', () => {
    test('classes named in one place and filtered', () => {
      const tags = fs.readFileSync(
        path.join(CANVAS_DIR, '..', 'shared', 'inlineEditTags.ts'),
        'utf8',
      );
      expect(/export const ATOMCRAFTER_CLASSES = new Set\(\[/.test(tags), ['the classes the canvas adds are named in one place', 'a second list of them will drift from the first'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const source = canvasEngineSource();
      const raw = source.split('\n').filter((l) => /\[\.\.\.\w+\.classList\]/.test(l));
      expect(raw.length === 1 && /ownClasses/.test(raw[0]), ['and every reported class list is filtered through it', raw.join('\n    ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('marked instance uses the same narrowing logic', () => {
      const source = canvasEngineSource();
      const roots = source.slice(source.indexOf('const openedRoots'), source.indexOf('let openedEls'));
      expect(/focusRoots\(\)/.test(roots), ['the marked instance is the one the rest of the canvas narrows to', 'openedRoots works the instance out for itself'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const focus = source.slice(source.indexOf('const focusRoots'), source.indexOf('const inFocus'));
      expect(/taggedPlaces\(focusPath\)/.test(focus) && /places\[focusOcc\]/.test(focus), ['an instance with no marker pair counts copies the way the click does', focus].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });
});
