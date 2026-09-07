// @vitest-environment jsdom
// Where a component instance is named on the page.
// Ported from test/instance-root.js

import fs from 'fs';
import { designHash, loadPreload, stubRects, PRELOAD } from './loadPreload.ts';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const SELECT = 'src/components/FormSelect.astro|';
const SECTION = 'src/components/Section.astro|';
const LAYOUT = 'src/layouts/BaseLayout.astro|';
const BUTTON = 'src/components/Button.astro|';

describe('instance-root — where a component instance is named on the page', () => {
  let sent: any[];
  let post: (data: any) => void;

  beforeAll(async () => {
    designHash();
    document.body.className = 'page';
    document.body.setAttribute('data-avb-p', `${LAYOUT}1.1`);
    document.body.innerHTML = `
      <main data-avb-p="${LAYOUT}1.1.2">
        <!--avb-s:0.1-->
        <section class="section" data-avb-p="${LAYOUT}1.1.2.0 ${SECTION}0 ${SECTION}0.0.0 0.1">
          <div class="container" data-avb-p="${SECTION}0.0.0.1.0.0 0.1">
            <label class="field" data-avb-p="${SELECT}0.0.0">
              <span class="field_label" data-avb-p="${SELECT}0.0.0.0">State</span>
              <span class="control" data-avb-p="${SELECT}0.0.0.1">
                <select class="field_control" data-avb-p="${SELECT}0.0.0.1.0 0.1.0.0"></select>
              </span>
            </label>
            <button class="button" data-avb-p="${BUTTON}0.0.0 0.1.0.1">Go</button>
          </div>
        </section>
        <!--avb-e:0.1-->
        <!--avb-s:${LAYOUT}1.1.3-->
        <!--avb-s:0.2-->
        <section class="plain" data-avb-p="0.2">
          <p class="plain_text" data-avb-p="0.2.0">Making a difference</p>
        </section>
        <!--avb-e:0.2-->
        <!--avb-e:${LAYOUT}1.1.3-->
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

  const q = (sel: string) => document.querySelector(sel) as Element;
  const carries = (el: Element, p: string) => (el.getAttribute('data-avb-p') || '').split(' ').includes(p);
  const boxFor = (p: string) => {
    post({ type: 'avb:track', paths: [p], scope: '', focus: '', focusOcc: 0 });
    const rects = sent.filter((m) => m.type === 'avb:rects').pop();
    return ((rects?.rects || {})[p] || [])[0];
  };

  test('the field answers to the instance and outlines as the whole field', () => {
    check('the field answers to the instance', carries(q('label.field'), '0.1.0.0'), q('label.field').getAttribute('data-avb-p'));
    check(
      'and so does the control it came in on',
      carries(q('select.field_control'), '0.1.0.0'),
      q('select.field_control').getAttribute('data-avb-p')
    );
    const box = boxFor('0.1.0.0');
    check('the outline is the whole field', box && box.h === 80 && box.y === 100, JSON.stringify(box));
    check('not just the control inside it', !(box && box.h === 30), JSON.stringify(box));
  });

  test("a click on the field's own label reaches the component", () => {
    sent.length = 0;
    q('span.field_label').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const msg = sent.filter((m) => m.type === 'avb:click-node').pop();
    check('a click on the label reaches the component', msg?.path === '0.1.0.0', JSON.stringify(msg));
  });

  test('a slotted section is not renamed onto the layout', () => {
    check('the layout body is not given the page path', !carries(q('body'), '0.1'), q('body').getAttribute('data-avb-p'));
    check('nor is <main>', !carries(q('main'), '0.1'), q('main').getAttribute('data-avb-p'));
    check('the section still has it', carries(q('section'), '0.1'), q('section').getAttribute('data-avb-p'));
    const box = boxFor('0.1');
    check('and it measures as the section, not the page', box && box.h === 500, JSON.stringify(box));
  });

  test('a component named on its root is left alone', () => {
    check('a component named on its root is left alone', carries(q('button.button'), '0.1.0.1'));
    const box = boxFor('0.1.0.1');
    check('and measures as itself', box && box.h === 40, JSON.stringify(box));
  });

  test("a page with no components does not climb a section onto the layout", () => {
    check(
      "the layout is not given the page's name for a section",
      !carries(q('body'), '0.2'),
      q('body').getAttribute('data-avb-p')
    );
    check(
      'and neither is anything else on the way up',
      !carries(q('main'), '0.2'),
      q('main').getAttribute('data-avb-p')
    );
    check(
      "the section did pick up the layout's namespace, which is what tempted it",
      (q('section.plain').getAttribute('data-avb-p') || '').includes(LAYOUT),
      q('section.plain').getAttribute('data-avb-p')
    );
    check(
      'the section it belongs to still has it',
      carries(q('section.plain'), '0.2'),
      q('section.plain').getAttribute('data-avb-p')
    );
    const box = boxFor('0.2');
    check('so the outline hugs the section', box && box.y === 600 && box.h === 300, JSON.stringify(box));
    check('rather than the page around it', !(box && box.h >= 4000), JSON.stringify(box));
    sent.length = 0;
    q('p.plain_text').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const msg = sent.filter((m) => m.type === 'avb:click-node').pop();
    check('and a click inside it reaches what is inside it', msg?.path === '0.2.0', JSON.stringify(msg));
  });

  test('the promotion rule lives in one place and refuses to climb a root', () => {
    const source = fs.readFileSync(PRELOAD, 'utf8');
    check(
      'the rule lives in one place',
      /const promoteInstanceTags = \(\) => \{/.test(source),
      'the promotion is inlined somewhere and will drift'
    );
    check(
      'and it refuses to climb out of a root',
      /a root: leave it alone/.test(source),
      'nothing stops the climb at a component that names itself'
    );
    check(
      'and only moves a name that arrived on a spread',
      /rodeIn\(el, p\)/.test(source),
      'an element the page named itself can still be climbed away from'
    );
  });
});
