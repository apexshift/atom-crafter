// @vitest-environment jsdom
// Where a component instance is named on the page.
// Ported from test/instance-root.js

import fs from 'fs';
import { designHash, loadPreload, stubRects, canvasEngineSource, type CanvasMessage, type CanvasCommand } from '../loadPreload.ts';
const SELECT = 'src/components/FormSelect.astro|';
const SECTION = 'src/components/Section.astro|';
const LAYOUT = 'src/layouts/BaseLayout.astro|';
const BUTTON = 'src/components/Button.astro|';

describe('instance-root — where a component instance is named on the page', () => {
  let sent: CanvasMessage[];
  let post: (data: CanvasCommand) => void;

  beforeAll(async () => {
    designHash();
    document.body.className = 'page';
    document.body.setAttribute('data-atom-path', `${LAYOUT}1.1`);
    document.body.innerHTML = `
      <main data-atom-path="${LAYOUT}1.1.2">
        <!--atom-start:0.1-->
        <section class="section" data-atom-path="${LAYOUT}1.1.2.0 ${SECTION}0 ${SECTION}0.0.0 0.1">
          <div class="container" data-atom-path="${SECTION}0.0.0.1.0.0 0.1">
            <label class="field" data-atom-path="${SELECT}0.0.0">
              <span class="field_label" data-atom-path="${SELECT}0.0.0.0">State</span>
              <span class="control" data-atom-path="${SELECT}0.0.0.1">
                <select class="field_control" data-atom-path="${SELECT}0.0.0.1.0 0.1.0.0"></select>
              </span>
            </label>
            <button class="button" data-atom-path="${BUTTON}0.0.0 0.1.0.1">Go</button>
          </div>
        </section>
        <!--atom-end:0.1-->
        <!--atom-start:${LAYOUT}1.1.3-->
        <!--atom-start:0.2-->
        <section class="plain" data-atom-path="0.2">
          <p class="plain_text" data-atom-path="0.2.0">Making a difference</p>
        </section>
        <!--atom-end:0.2-->
        <!--atom-end:${LAYOUT}1.1.3-->
      </main>
    `;
    stubRects(window, {
      field: [0, 100, 300, 80],
      field_label: [0, 100, 300, 20],
      control: [0, 130, 300, 50],
      field_control: [0, 130, 300, 30],
      button: [0, 200, 100, 40],
      container: [0, 50, 400, 400],
      section: [0, 0, 400, 500],
      page: [0, 0, 400, 4000],
      plain: [0, 600, 400, 300],
      plain_text: [20, 620, 200, 30],
    });

    const loaded = loadPreload(window);
    sent = loaded.sent;
    post = loaded.post;
    await new Promise((r) => setTimeout(r, 60));
  });

  const q = (sel: string) => { const el = document.querySelector(sel); if (!el) throw new Error(`no element: ${sel}`); return el; };
  const carries = (el: Element, p: string) => (el.getAttribute('data-atom-path') || '').split(' ').includes(p);
  const boxFor = (p: string) => {
    post({ type: 'atom:track', paths: [p], scope: '', focus: '', focusOcc: 0 });
    const rects = sent.filter((m) => m.type === 'atom:rects').pop();
    return ((rects?.rects || {})[p] || [])[0];
  };

  test('the field answers to the instance and outlines as the whole field', () => {
    expect(carries(q('label.field'), '0.1.0.0'), ['the field answers to the instance', q('label.field').getAttribute('data-atom-path')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(carries(q('select.field_control'), '0.1.0.0'), ['and so does the control it came in on', q('select.field_control').getAttribute('data-atom-path')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const box = boxFor('0.1.0.0');
    expect(box && box.h === 80 && box.y === 100, ['the outline is the whole field', JSON.stringify(box)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!(box && box.h === 30), ['not just the control inside it', JSON.stringify(box)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test("a click on the field's own label reaches the component", () => {
    sent.length = 0;
    q('span.field_label').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const msg = sent.filter((m) => m.type === 'atom:click-node').pop();
    expect(msg?.path === '0.1.0.0', ['a click on the label reaches the component', JSON.stringify(msg)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a slotted section is not renamed onto the layout', () => {
    expect(!carries(q('body'), '0.1'), ['the layout body is not given the page path', q('body').getAttribute('data-atom-path')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!carries(q('main'), '0.1'), ['nor is <main>', q('main').getAttribute('data-atom-path')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(carries(q('section'), '0.1'), ['the section still has it', q('section').getAttribute('data-atom-path')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const box = boxFor('0.1');
    expect(box && box.h === 500, ['and it measures as the section, not the page', JSON.stringify(box)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a component named on its root is left alone', () => {
    expect(carries(q('button.button'), '0.1.0.1'), 'a component named on its root is left alone').toBe(true);
    const box = boxFor('0.1.0.1');
    expect(box && box.h === 40, ['and measures as itself', JSON.stringify(box)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test("a page with no components does not climb a section onto the layout", () => {
    expect(!carries(q('body'), '0.2'), ["the layout is not given the page's name for a section", q('body').getAttribute('data-atom-path')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!carries(q('main'), '0.2'), ['and neither is anything else on the way up', q('main').getAttribute('data-atom-path')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((q('section.plain').getAttribute('data-atom-path') || '').includes(LAYOUT), ["the section did pick up the layout's namespace, which is what tempted it", q('section.plain').getAttribute('data-atom-path')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(carries(q('section.plain'), '0.2'), ['the section it belongs to still has it', q('section.plain').getAttribute('data-atom-path')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const box = boxFor('0.2');
    expect(box && box.y === 600 && box.h === 300, ['so the outline hugs the section', JSON.stringify(box)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!(box && box.h >= 4000), ['rather than the page around it', JSON.stringify(box)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    sent.length = 0;
    q('p.plain_text').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const msg = sent.filter((m) => m.type === 'atom:click-node').pop();
    expect(msg?.path === '0.2.0', ['and a click inside it reaches what is inside it', JSON.stringify(msg)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the promotion rule lives in one place and refuses to climb a root', () => {
    const source = canvasEngineSource();
    expect(/const promoteInstanceTags = \(\) => \{/.test(source), ['the rule lives in one place', 'the promotion is inlined somewhere and will drift'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/a root: leave it alone/.test(source), ['and it refuses to climb out of a root', 'nothing stops the climb at a component that names itself'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/rodeIn\(el, p\)/.test(source), ['and only moves a name that arrived on a spread', 'an element the page named itself can still be climbed away from'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
