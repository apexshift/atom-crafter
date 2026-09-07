// @vitest-environment node
// The boxes a hovered node draws on the canvas.
// Ported from test/outlines.js — outlineBoxes via ESM, preload via CJS (Node env).

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { onePerPlace, hoverIsSelection, sameCopy } from '../src/outlineBoxes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const Module = require('module') as typeof import('module') & { prototype: { require: (...args: any[]) => any } };
const { JSDOM } = require('jsdom') as typeof import('jsdom');
const PRELOAD = path.join(__dirname, '..', 'electron', 'preload.js');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const stacked = (n: number, a = 0.14) => 1 - (1 - a) ** n;

describe('outlines — the boxes a hovered node draws on the canvas', () => {
  describe('one box per place', () => {
    const hero = box(0, 100, 1200, 800);
    const fourteen = () => Array.from({ length: 14 }, () => ({ ...hero }));

    test('one box is one box', () => {
      check('one box is one box', onePerPlace([hero]).length === 1);
    });
    test('the same box reported fourteen times is one box', () => {
      check(
        'the same box reported fourteen times is one box',
        onePerPlace(fourteen()).length === 1,
        `${onePerPlace(fourteen()).length} boxes`
      );
    });
    test('so the fill stays the fill', () => {
      check(
        'so the fill stays the fill',
        Math.abs(stacked(onePerPlace(fourteen()).length) - 0.14) < 1e-9,
        `the page would be ${Math.round(stacked(14) * 100)}% green`
      );
    });
    test('a box a rounding error off is still the same place', () => {
      check(
        'a box a rounding error off is still the same place',
        onePerPlace([hero, box(0.4, 100.2, 1199.7, 799.6)]).length === 1
      );
    });
    test('a box inside another is covered by it', () => {
      check('a box inside another is covered by it', onePerPlace([hero, box(40, 200, 300, 100)]).length === 1);
    });

    const items = [box(0, 0, 300, 200), box(0, 220, 300, 200), box(0, 440, 300, 200)];
    test('every copy in a loop keeps its box', () => {
      check('every copy in a loop keeps its box', onePerPlace(items).length === 3);
    });
    test('in the order they are on the page', () => {
      check(
        'in the order they are on the page',
        onePerPlace(items).map((b) => b.y).join(',') === '0,220,440',
        onePerPlace(items).map((b) => b.y).join(',')
      );
    });
    test('and duplicates among them collapse without taking the rest', () => {
      check(
        'and duplicates among them collapse without taking the rest',
        onePerPlace([items[0], { ...items[0] }, items[1]]).length === 2
      );
    });
    test('two boxes that merely overlap are still two boxes', () => {
      check(
        'two boxes that merely overlap are still two boxes',
        onePerPlace([box(0, 0, 100, 100), box(50, 50, 100, 100)]).length === 2
      );
    });
    test('an empty box is not drawn', () => {
      check('an empty box is not drawn', onePerPlace([box(10, 10, 0, 0), hero]).length === 1);
    });
    test('nothing at all is nothing', () => {
      check('nothing at all is nothing', onePerPlace(undefined).length === 0);
    });
  });

  describe('hovering a sibling in the same loop', () => {
    const at = (p: string, occ: number) => ({ path: p, occ });
    test('hovering the copy that is selected draws no second outline', () => {
      check(
        'hovering the copy that is selected draws no second outline',
        hoverIsSelection(at('0.1', 1), at('0.1', 1))
      );
    });
    test('hovering another copy of it does', () => {
      check(
        'hovering another copy of it does',
        !hoverIsSelection(at('0.1', 0), at('0.1', 1)),
        'a sibling in the loop is unhoverable'
      );
    });
    test('and so does another node entirely', () => {
      check('and so does another node entirely', !hoverIsSelection(at('0.2', 0), at('0.1', 0)));
    });
    test('the first copy is the one a selection with no occurrence means', () => {
      check(
        'the first copy is the one a selection with no occurrence means',
        hoverIsSelection(at('0.1', 0), { path: '0.1' })
      );
    });
    test('a navigator hover on the selected node draws nothing extra', () => {
      check(
        'a navigator hover on the selected node draws nothing extra',
        hoverIsSelection({ path: '0.1', occ: null }, at('0.1', 2))
      );
    });
    test('a navigator hover on another node still draws', () => {
      check(
        'a navigator hover on another node still draws',
        !hoverIsSelection({ path: '0.1', occ: null }, at('0.2', 0))
      );
    });
    test('nothing hovered is not the selection', () => {
      check('nothing hovered is not the selection', !hoverIsSelection(null, at('0.1', 0)));
    });
    test('and nothing selected leaves the hover alone', () => {
      check('and nothing selected leaves the hover alone', !hoverIsSelection(at('0.1', 0), null));
    });
  });

  describe('stepping within the copy you are looking at', () => {
    test('↑ to the parent stays in the copy', () => {
      check('↑ to the parent stays in the copy', sameCopy('0.1.2.0', '0.1.2'));
    });
    test('↓ into a child does too', () => {
      check('↓ into a child does too', sameCopy('0.1.2', '0.1.2.0'));
    });
    test('and → to a sibling', () => {
      check('and → to a sibling', sameCopy('0.1.2', '0.1.3'));
    });
    test('however deep it is', () => {
      check('however deep it is', sameCopy('0.1.2.3.4', '0.1.2.3.5'));
    });
    test('a jump somewhere else starts at the first copy again', () => {
      check(
        'a jump somewhere else starts at the first copy again',
        !sameCopy('0.1.2.0', '0.9.0'),
        'an unrelated node kept an occurrence that means nothing there'
      );
    });
    test("a cousin is somewhere else too", () => {
      check("a cousin is somewhere else too", !sameCopy('0.1.2.0', '0.1.3.0'));
    });
    test('and so is the same path in another file', () => {
      check('and so is the same path in another file', !sameCopy('src/A.astro|0.1', 'src/B.astro|0.1'));
    });
    test('within one file it still counts', () => {
      check('within one file it still counts', sameCopy('src/A.astro|0.1.0', 'src/A.astro|0.1'));
    });
    test('nothing selected before is not a step', () => {
      check('nothing selected before is not a step', !sameCopy(null, '0.1'));
    });
    test('and neither is standing still', () => {
      check('and neither is standing still', !sameCopy('0.1', '0.1'));
    });
  });

  describe('the overlay uses it', () => {
    const pane = fs.readFileSync(path.join(__dirname, '..', 'src', 'panels', 'PreviewPane.jsx'), 'utf8');
    test('a navigator hover draws one box per place', () => {
      check(
        'a navigator hover draws one box per place',
        /o\.occ == null \? onePerPlace\(all\)/.test(pane),
        'the hover outlines are back to one box per run'
      );
    });
    test('the overlay asks it rather than comparing paths', () => {
      check(
        'the overlay asks it rather than comparing paths',
        /!hoverIsSelection\(\{ path: hoverPath, occ: hoverOccUsed \}/.test(pane),
        'the hover outline is back to comparing paths, which a loop breaks'
      );
    });
    test('a step within a copy keeps it', () => {
      check(
        'a step within a copy keeps it',
        /if \(sameCopy\(previous, selPath\)\) return;/.test(pane),
        'every selection outside the canvas is back to meaning the first copy'
      );
    });
    test('and so does the dimming around a component being edited', () => {
      check(
        'and so does the dimming around a component being edited',
        /onePerPlace\(rects\[focusPath\]\)/.test(pane),
        'the focus scrim stacks, so the page goes black instead of dim'
      );
    });
  });

  test('what the page reports', async () => {
    const marked = (p: string, html: string) => `<!--avb-s:${p}-->${html}<!--avb-e:${p}-->`;
    const dom = new JSDOM(
      `<!doctype html><body>
      ${marked('0.1', '<section data-box="section"><h1 data-box="heading">Hi</h1></section>')}
      ${marked('0.2', '<article data-box="one">one</article>')}
      ${marked('0.2', '<article data-box="two">two</article>')}
      <h2 data-box="head">
        <div class="split-line"><strong data-avb-p="0.3" data-box="hollow"></strong> Human-centric</div>
        <div class="split-line"><strong data-avb-p="0.3" data-box="word">strategies</strong> to cut</div>
      </h2>
      <div>
        <article data-avb-p="src/components/Card.astro|0.0.0 0.6.0" data-box="card-one">
          <span data-avb-p="src/components/Card.astro|0.0.0.1" data-box="card-one-text">a</span>
        </article>
        <article data-avb-p="src/components/Card.astro|0.0.0 0.6.1" data-box="card-two">
          <span data-avb-p="src/components/Card.astro|0.0.0.1" data-box="card-two-text">b</span>
        </article>
      </div>
      <ul data-box="links">
        ${marked('0.4.0', '<li data-box="li-one"><a data-avb-p="0.4.0.0" data-box="link-one">Instagram</a></li>')}
        ${marked('0.4.0', '<li data-box="li-two"><a data-avb-p="0.4.0.0" data-box="link-two">YouTube</a></li>')}
        ${marked('0.4.0', '<li data-box="li-three"><a data-avb-p="0.4.0.0" data-box="link-three">LinkedIn</a></li>')}
      </ul>
    </body>`,
      { url: 'http://localhost:4321/#avb-design', pretendToBeVisual: true }
    );
    const { window } = dom;
    const boxes: Record<string, [number, number, number, number]> = {
      section: [0, 100, 1200, 800],
      heading: [10, 120, 400, 60],
      one: [0, 900, 400, 200],
      two: [0, 1120, 400, 200],
      head: [0, 1400, 600, 120],
      hollow: [0, 1400, 0, 50],
      word: [0, 1460, 172, 50],
      'card-one': [0, 2000, 300, 100],
      'card-one-text': [10, 2010, 200, 20],
      'card-two': [0, 2200, 300, 100],
      'card-two-text': [10, 2210, 200, 20],
      links: [0, 1600, 600, 40],
      'li-one': [0, 1600, 120, 40],
      'li-two': [130, 1600, 120, 40],
      'li-three': [260, 1600, 120, 40],
      'link-one': [0, 1600, 100, 20],
      'link-two': [130, 1600, 100, 20],
      'link-three': [260, 1600, 100, 20],
    };
    window.Element.prototype.getBoundingClientRect = function () {
      const [x, y, w, h] = boxes[(this as Element).getAttribute('data-box') || ''] || [0, 0, 0, 0];
      return { x, y, width: w, height: h, left: x, top: y, right: x + w, bottom: y + h };
    };
    const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
    window.Range.prototype.getBoundingClientRect = () => NO_BOX;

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
    await new Promise((resolve) => setTimeout(resolve, 50));

    const boxesFor = (p: string) => {
      const ev = new window.MessageEvent('message', { data: { type: 'avb:track', paths: [p] } });
      Object.defineProperty(ev, 'source', { value: (window as any).parent });
      window.dispatchEvent(ev);
      const last = sent.filter((m) => m.type === 'avb:rects').pop();
      return (last?.rects || {})[p] || [];
    };

    {
      const boxes3 = boxesFor('0.3');
      check('the word is what gets measured', boxes3.length === 1, JSON.stringify(boxes3));
      check(
        'and the box is the word, not a bar beside it',
        boxes3[0]?.w === 172 && boxes3[0]?.h === 50,
        JSON.stringify(boxes3[0])
      );
      check('at the line the word is on', boxes3[0]?.y === 1460, JSON.stringify(boxes3[0]));
    }

    {
      const linkBoxes = boxesFor('0.4.0.0');
      check('each copy of the link is a box', linkBoxes.length === 3, JSON.stringify(linkBoxes));
      check(
        'in the order they are down the page',
        linkBoxes.map((b: any) => b.x).join(',') === '0,130,260',
        JSON.stringify(linkBoxes.map((b: any) => b.x))
      );
      const clickOn = (name: string) => {
        const el = window.document.querySelector(`[data-box="${name}"]`);
        sent.length = 0;
        el!.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
        return sent.filter((m) => m.type === 'avb:click-node').pop();
      };
      const design = new window.MessageEvent('message', { data: { type: 'avb:design', on: true } });
      Object.defineProperty(design, 'source', { value: (window as any).parent });
      window.dispatchEvent(design);

      check('clicking the first link says so', clickOn('link-one')?.occurrence === 0, JSON.stringify(clickOn('link-one')));
      check(
        'clicking the second says the second',
        clickOn('link-two')?.occurrence === 1,
        JSON.stringify(clickOn('link-two'))
      );
      check(
        'and the third the third',
        clickOn('link-three')?.occurrence === 2,
        JSON.stringify(clickOn('link-three'))
      );
      check(
        'all of them naming the same node',
        clickOn('link-three')?.path === '0.4.0.0',
        JSON.stringify(clickOn('link-three'))
      );
    }

    const patch = (p: string) => {
      const el = window.document.querySelector(p === '0.1' ? 'section' : 'article')!;
      el.parentNode!.insertBefore(window.document.createComment(`avb-s:${p}`), el);
      el.parentNode!.insertBefore(window.document.createComment(`avb-e:${p}`), el.nextSibling);
      window.document.dispatchEvent(new window.Event('avb:morphed'));
    };

    check('a section is one box', boxesFor('0.1').length === 1, JSON.stringify(boxesFor('0.1')));
    check('a loop child is one box per item', boxesFor('0.2').length === 2, JSON.stringify(boxesFor('0.2')));

    patch('0.1');
    check(
      'and still one box after the page is patched',
      boxesFor('0.1').length === 1,
      `${boxesFor('0.1').length} boxes — one edit, one extra copy of the same place`
    );
    patch('0.1');
    patch('0.1');
    check(
      'however many times it is patched',
      boxesFor('0.1').length === 1,
      `${boxesFor('0.1').length} boxes after three edits, painting the fill ${Math.round(
        stacked(boxesFor('0.1').length) * 100
      )}% over the section`
    );
    check(
      'the loop still has its two',
      boxesFor('0.2').length === 2,
      JSON.stringify(boxesFor('0.2'))
    );

    {
      const old = window.document.querySelector('section')!;
      const fresh = window.document.createElement('section');
      boxes.moved = [0, 300, 1200, 500];
      fresh.setAttribute('data-box', 'moved');
      old.parentNode!.insertBefore(window.document.createComment('avb-s:0.1'), old);
      old.parentNode!.insertBefore(fresh, old);
      old.parentNode!.insertBefore(window.document.createComment('avb-e:0.1'), fresh.nextSibling);
      old.remove();
      window.document.dispatchEvent(new window.Event('avb:morphed'));
      const drawn = boxesFor('0.1');
      check('a node the page replaced is one box', drawn.length === 1, JSON.stringify(drawn));
      check('at the place it is now', drawn[0]?.y === 300, JSON.stringify(drawn));
    }

    {
      const heard = () => sent.filter((m) => m.type === 'avb:modifiers');
      sent.length = 0;
      window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }));
      check('shift on the page is forwarded', heard().length === 1, JSON.stringify(sent));
      check('as being held', heard()[0]?.shiftKey === true, JSON.stringify(heard()[0]));

      sent.length = 0;
      window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'a', shiftKey: true }));
      check('and typing on does not repeat it', heard().length === 0, JSON.stringify(sent));

      sent.length = 0;
      window.dispatchEvent(new window.KeyboardEvent('keyup', { key: 'Shift', shiftKey: false, altKey: true }));
      check('letting go of it is forwarded too', heard()[0]?.shiftKey === false, JSON.stringify(heard()[0]));
      check('along with what is still held', heard()[0]?.altKey === true, JSON.stringify(heard()[0]));

      sent.length = 0;
      window.dispatchEvent(new window.Event('blur'));
      check('and losing focus holds nothing', heard()[0]?.altKey === false, JSON.stringify(heard()[0]));
    }

    {
      const lastSent = () => {
        const last = sent.filter((m) => m.type === 'avb:rects').pop();
        return (last?.rects || {})['0.1']?.[0] || null;
      };
      boxesFor('0.1');
      const key = window.document.querySelector('section')!.getAttribute('data-box')!;
      boxes[key] = [0, 100, 1200, 640];
      sent.length = 0;
      const style = window.document.createElement('style');
      style.textContent = '.section { padding-bottom: 2rem }';
      window.document.head.appendChild(style);
      await new Promise((resolve) => setTimeout(resolve, 60));
      check('a stylesheet arriving re-measures the page', sent.some((m) => m.type === 'avb:rects'), 'nothing was measured');
      check('and the box it reports is the new one', lastSent()?.h === 640, JSON.stringify(lastSent()));

      boxes[key] = [0, 100, 1200, 700];
      sent.length = 0;
      style.textContent = '.section { padding-bottom: 4rem }';
      await new Promise((resolve) => setTimeout(resolve, 60));
      check('editing a stylesheet in place re-measures too', lastSent()?.h === 700, JSON.stringify(lastSent()));

      sent.length = 0;
      style.textContent = '.section { padding-bottom: 5rem }';
      await new Promise((resolve) => setTimeout(resolve, 10));
      boxes[key] = [0, 100, 1200, 760];
      await new Promise((resolve) => setTimeout(resolve, 200));
      check('a layout that settles late is measured again', lastSent()?.h === 760, JSON.stringify(lastSent()));
    }

    {
      const inside = (p: string, focus: string, occ = 0) => {
        const ev = new window.MessageEvent('message', {
          data: {
            type: 'avb:track',
            paths: [p],
            scope: 'src/components/Card.astro|',
            focus,
            focusOcc: occ,
          },
        });
        Object.defineProperty(ev, 'source', { value: (window as any).parent });
        window.dispatchEvent(ev);
        const last = sent.filter((m) => m.type === 'avb:rects').pop();
        return (last?.rects || {})[p] || [];
      };
      const TEXT = 'src/components/Card.astro|0.0.0.1';

      const second = inside(TEXT, '0.6.1');
      check('a path inside the open card is one box', second.length === 1, JSON.stringify(second));
      check('and it is the card that was opened', second[0]?.y === 2210, JSON.stringify(second[0]));

      const first = inside(TEXT, '0.6.0');
      check('opening the other card moves it', first[0]?.y === 2010, JSON.stringify(first[0]));
      check('still one box', first.length === 1, JSON.stringify(first));

      const root = inside('src/components/Card.astro|0.0.0', '0.6.1');
      check('the component root is one box too', root.length === 1, JSON.stringify(root));
      check('around the open card', root[0]?.y === 2200 && root[0]?.h === 100, JSON.stringify(root[0]));
    }
  });
});
