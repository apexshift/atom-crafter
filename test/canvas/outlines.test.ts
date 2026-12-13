// @vitest-environment jsdom
// The boxes a hovered node draws on the canvas.
// Ported from test/outlines.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { onePerPlace, hoverIsSelection, sameCopy } from '../../electron-renderer/app/canvas/outlineBoxes.js';
import { designHash, loadPreload, stubRects } from '../loadPreload.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const stacked = (n: number, a = 0.14) => 1 - (1 - a) ** n;

describe('outlines — the boxes a hovered node draws on the canvas', () => {
  describe('one box per place', () => {
    const hero = box(0, 100, 1200, 800);
    const fourteen = () => Array.from({ length: 14 }, () => ({ ...hero }));

    test('one box is one box', () => {
      expect(onePerPlace([hero]).length === 1, 'one box is one box').toBe(true);
    });
    test('the same box reported fourteen times is one box', () => {
      expect(onePerPlace(fourteen()).length === 1, ['the same box reported fourteen times is one box', `${onePerPlace(fourteen()).length} boxes`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('so the fill stays the fill', () => {
      expect(Math.abs(stacked(onePerPlace(fourteen()).length) - 0.14) < 1e-9, ['so the fill stays the fill', `the page would be ${Math.round(stacked(14) * 100)}% green`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('a box a rounding error off is still the same place', () => {
      expect(onePerPlace([hero, box(0.4, 100.2, 1199.7, 799.6)]).length === 1, 'a box a rounding error off is still the same place').toBe(true);
    });
    test('a box inside another is covered by it', () => {
      expect(onePerPlace([hero, box(40, 200, 300, 100)]).length === 1, 'a box inside another is covered by it').toBe(true);
    });

    const items = [box(0, 0, 300, 200), box(0, 220, 300, 200), box(0, 440, 300, 200)];
    test('every copy in a loop keeps its box', () => {
      expect(onePerPlace(items).length === 3, 'every copy in a loop keeps its box').toBe(true);
    });
    test('in the order they are on the page', () => {
      expect(onePerPlace(items).map((b) => b.y).join(',') === '0,220,440', ['in the order they are on the page', onePerPlace(items).map((b) => b.y).join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('and duplicates among them collapse without taking the rest', () => {
      expect(onePerPlace([items[0], { ...items[0] }, items[1]]).length === 2, 'and duplicates among them collapse without taking the rest').toBe(true);
    });
    test('two boxes that merely overlap are still two boxes', () => {
      expect(onePerPlace([box(0, 0, 100, 100), box(50, 50, 100, 100)]).length === 2, 'two boxes that merely overlap are still two boxes').toBe(true);
    });
    test('an empty box is not drawn', () => {
      expect(onePerPlace([box(10, 10, 0, 0), hero]).length === 1, 'an empty box is not drawn').toBe(true);
    });
    test('nothing at all is nothing', () => {
      expect(onePerPlace(undefined).length === 0, 'nothing at all is nothing').toBe(true);
    });
  });

  describe('hovering a sibling in the same loop', () => {
    const at = (p: string, occ: number) => ({ path: p, occ });
    test('hovering the copy that is selected draws no second outline', () => {
      expect(hoverIsSelection(at('0.1', 1), at('0.1', 1)), 'hovering the copy that is selected draws no second outline').toBe(true);
    });
    test('hovering another copy of it does', () => {
      expect(!hoverIsSelection(at('0.1', 0), at('0.1', 1)), ['hovering another copy of it does', 'a sibling in the loop is unhoverable'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('and so does another node entirely', () => {
      expect(!hoverIsSelection(at('0.2', 0), at('0.1', 0)), 'and so does another node entirely').toBe(true);
    });
    test('the first copy is the one a selection with no occurrence means', () => {
      expect(hoverIsSelection(at('0.1', 0), { path: '0.1' }), 'the first copy is the one a selection with no occurrence means').toBe(true);
    });
    test('a structure hover on the selected node draws nothing extra', () => {
      expect(hoverIsSelection({ path: '0.1', occ: null }, at('0.1', 2)), 'a structure hover on the selected node draws nothing extra').toBe(true);
    });
    test('a structure hover on another node still draws', () => {
      expect(!hoverIsSelection({ path: '0.1', occ: null }, at('0.2', 0)), 'a structure hover on another node still draws').toBe(true);
    });
    test('nothing hovered is not the selection', () => {
      expect(!hoverIsSelection(null, at('0.1', 0)), 'nothing hovered is not the selection').toBe(true);
    });
    test('and nothing selected leaves the hover alone', () => {
      expect(!hoverIsSelection(at('0.1', 0), null), 'and nothing selected leaves the hover alone').toBe(true);
    });
  });

  describe('stepping within the copy you are looking at', () => {
    test('↑ to the parent stays in the copy', () => {
      expect(sameCopy('0.1.2.0', '0.1.2'), '↑ to the parent stays in the copy').toBe(true);
    });
    test('↓ into a child does too', () => {
      expect(sameCopy('0.1.2', '0.1.2.0'), '↓ into a child does too').toBe(true);
    });
    test('and → to a sibling', () => {
      expect(sameCopy('0.1.2', '0.1.3'), 'and → to a sibling').toBe(true);
    });
    test('however deep it is', () => {
      expect(sameCopy('0.1.2.3.4', '0.1.2.3.5'), 'however deep it is').toBe(true);
    });
    test('a jump somewhere else starts at the first copy again', () => {
      expect(!sameCopy('0.1.2.0', '0.9.0'), ['a jump somewhere else starts at the first copy again', 'an unrelated node kept an occurrence that means nothing there'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test("a cousin is somewhere else too", () => {
      expect(!sameCopy('0.1.2.0', '0.1.3.0'), "a cousin is somewhere else too").toBe(true);
    });
    test('and so is the same path in another file', () => {
      expect(!sameCopy('src/A.astro|0.1', 'src/B.astro|0.1'), 'and so is the same path in another file').toBe(true);
    });
    test('within one file it still counts', () => {
      expect(sameCopy('src/A.astro|0.1.0', 'src/A.astro|0.1'), 'within one file it still counts').toBe(true);
    });
    test('nothing selected before is not a step', () => {
      expect(!sameCopy(null, '0.1'), 'nothing selected before is not a step').toBe(true);
    });
    test('and neither is standing still', () => {
      expect(!sameCopy('0.1', '0.1'), 'and neither is standing still').toBe(true);
    });
  });

  describe('the overlay uses it', () => {
    const pane = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'app', 'canvas', 'PreviewPane.tsx'), 'utf8');
    test('a structure hover draws one box per place', () => {
      expect(/o\.occ == null \? onePerPlace\(all\)/.test(pane), ['a structure hover draws one box per place', 'the hover outlines are back to one box per run'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('the overlay asks it rather than comparing paths', () => {
      expect(/!hoverIsSelection\(\{ path: hoverPath, occ: hoverOccUsed \}/.test(pane), ['the overlay asks it rather than comparing paths', 'the hover outline is back to comparing paths, which a loop breaks'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('a step within a copy keeps it', () => {
      expect(/if \(sameCopy\(previous, selPath\)\) return;/.test(pane), ['a step within a copy keeps it', 'every selection outside the canvas is back to meaning the first copy'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('and so does the dimming around a component being edited', () => {
      expect(/onePerPlace\(rects\[focusPath\]\)/.test(pane), ['and so does the dimming around a component being edited', 'the focus scrim stacks, so the page goes black instead of dim'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  test('what the page reports', async () => {
    const marked = (p: string, html: string) => `<!--atom-start:${p}-->${html}<!--atom-end:${p}-->`;
    designHash();
    document.body.innerHTML = `
      ${marked('0.1', '<section data-box="section"><h1 data-box="heading">Hi</h1></section>')}
      ${marked('0.2', '<article data-box="one">one</article>')}
      ${marked('0.2', '<article data-box="two">two</article>')}
      <h2 data-box="head">
        <div class="split-line"><strong data-atom-path="0.3" data-box="hollow"></strong> Human-centric</div>
        <div class="split-line"><strong data-atom-path="0.3" data-box="word">strategies</strong> to cut</div>
      </h2>
      <div>
        <article data-atom-path="src/components/Card.astro|0.0.0 0.6.0" data-box="card-one">
          <span data-atom-path="src/components/Card.astro|0.0.0.1" data-box="card-one-text">a</span>
        </article>
        <article data-atom-path="src/components/Card.astro|0.0.0 0.6.1" data-box="card-two">
          <span data-atom-path="src/components/Card.astro|0.0.0.1" data-box="card-two-text">b</span>
        </article>
      </div>
      <ul data-box="links">
        ${marked('0.4.0', '<li data-box="li-one"><a data-atom-path="0.4.0.0" data-box="link-one">Instagram</a></li>')}
        ${marked('0.4.0', '<li data-box="li-two"><a data-atom-path="0.4.0.0" data-box="link-two">YouTube</a></li>')}
        ${marked('0.4.0', '<li data-box="li-three"><a data-atom-path="0.4.0.0" data-box="link-three">LinkedIn</a></li>')}
      </ul>
    `;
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
    stubRects(window, boxes);

    const loaded = loadPreload(window);
    const sent = loaded.sent;
    await new Promise((resolve) => setTimeout(resolve, 50));

    const boxesFor = (p: string) => {
      loaded.post({ type: 'atom:track', paths: [p] });
      const last = sent.filter((m) => m.type === 'atom:rects').pop();
      return (last?.rects || {})[p] || [];
    };

    {
      const boxes3 = boxesFor('0.3');
      expect(boxes3.length === 1, ['the word is what gets measured', JSON.stringify(boxes3)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(boxes3[0]?.w === 172 && boxes3[0]?.h === 50, ['and the box is the word, not a bar beside it', JSON.stringify(boxes3[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(boxes3[0]?.y === 1460, ['at the line the word is on', JSON.stringify(boxes3[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    {
      const linkBoxes = boxesFor('0.4.0.0');
      expect(linkBoxes.length === 3, ['each copy of the link is a box', JSON.stringify(linkBoxes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(linkBoxes.map((b) => b.x).join(',') === '0,130,260', ['in the order they are down the page', JSON.stringify(linkBoxes.map((b) => b.x))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const clickOn = (name: string) => {
        const el = document.querySelector(`[data-box="${name}"]`);
        sent.length = 0;
        el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        return sent.filter((m) => m.type === 'atom:click-node').pop();
      };
      loaded.post({ type: 'atom:design', on: true });

      expect(clickOn('link-one')?.occurrence === 0, ['clicking the first link says so', JSON.stringify(clickOn('link-one'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(clickOn('link-two')?.occurrence === 1, ['clicking the second says the second', JSON.stringify(clickOn('link-two'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(clickOn('link-three')?.occurrence === 2, ['and the third the third', JSON.stringify(clickOn('link-three'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(clickOn('link-three')?.path === '0.4.0.0', ['all of them naming the same node', JSON.stringify(clickOn('link-three'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    const patch = (p: string) => {
      const el = document.querySelector(p === '0.1' ? 'section' : 'article')!;
      el.parentNode!.insertBefore(document.createComment(`atom-start:${p}`), el);
      el.parentNode!.insertBefore(document.createComment(`atom-end:${p}`), el.nextSibling);
      document.dispatchEvent(new Event('atom:morphed'));
    };

    expect(boxesFor('0.1').length === 1, ['a section is one box', JSON.stringify(boxesFor('0.1'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(boxesFor('0.2').length === 2, ['a loop child is one box per item', JSON.stringify(boxesFor('0.2'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    patch('0.1');
    expect(boxesFor('0.1').length === 1, ['and still one box after the page is patched', `${boxesFor('0.1').length} boxes — one edit, one extra copy of the same place`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    patch('0.1');
    patch('0.1');
    expect(boxesFor('0.1').length === 1, ['however many times it is patched', `${boxesFor('0.1').length} boxes after three edits, painting the fill ${Math.round(
        stacked(boxesFor('0.1').length) * 100
      )}% over the section`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(boxesFor('0.2').length === 2, ['the loop still has its two', JSON.stringify(boxesFor('0.2'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    {
      const old = document.querySelector('section')!;
      const fresh = document.createElement('section');
      boxes.moved = [0, 300, 1200, 500];
      fresh.setAttribute('data-box', 'moved');
      old.parentNode!.insertBefore(document.createComment('atom-start:0.1'), old);
      old.parentNode!.insertBefore(fresh, old);
      old.parentNode!.insertBefore(document.createComment('atom-end:0.1'), fresh.nextSibling);
      old.remove();
      document.dispatchEvent(new Event('atom:morphed'));
      const drawn = boxesFor('0.1');
      expect(drawn.length === 1, ['a node the page replaced is one box', JSON.stringify(drawn)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(drawn[0]?.y === 300, ['at the place it is now', JSON.stringify(drawn)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    {
      const heard = () => sent.filter((m) => m.type === 'atom:modifiers');
      sent.length = 0;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }));
      expect(heard().length === 1, ['shift on the page is forwarded', JSON.stringify(sent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(heard()[0]?.shiftKey === true, ['as being held', JSON.stringify(heard()[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      sent.length = 0;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', shiftKey: true }));
      expect(heard().length === 0, ['and typing on does not repeat it', JSON.stringify(sent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      sent.length = 0;
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', shiftKey: false, altKey: true }));
      expect(heard()[0]?.shiftKey === false, ['letting go of it is forwarded too', JSON.stringify(heard()[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(heard()[0]?.altKey === true, ['along with what is still held', JSON.stringify(heard()[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      sent.length = 0;
      window.dispatchEvent(new Event('blur'));
      expect(heard()[0]?.altKey === false, ['and losing focus holds nothing', JSON.stringify(heard()[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    {
      const lastSent = () => {
        const last = sent.filter((m) => m.type === 'atom:rects').pop();
        return (last?.rects || {})['0.1']?.[0] || null;
      };
      boxesFor('0.1');
      const key = document.querySelector('section')!.getAttribute('data-box')!;
      boxes[key] = [0, 100, 1200, 640];
      sent.length = 0;
      const style = document.createElement('style');
      style.textContent = '.section { padding-bottom: 2rem }';
      document.head.appendChild(style);
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(sent.some((m) => m.type === 'atom:rects'), ['a stylesheet arriving re-measures the page', 'nothing was measured'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(lastSent()?.h === 640, ['and the box it reports is the new one', JSON.stringify(lastSent())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      boxes[key] = [0, 100, 1200, 700];
      sent.length = 0;
      style.textContent = '.section { padding-bottom: 4rem }';
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(lastSent()?.h === 700, ['editing a stylesheet in place re-measures too', JSON.stringify(lastSent())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      sent.length = 0;
      style.textContent = '.section { padding-bottom: 5rem }';
      await new Promise((resolve) => setTimeout(resolve, 10));
      boxes[key] = [0, 100, 1200, 760];
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(lastSent()?.h === 760, ['a layout that settles late is measured again', JSON.stringify(lastSent())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    {
      const inside = (p: string, focus: string, occ = 0) => {
        loaded.post({
          type: 'atom:track',
          paths: [p],
          scope: 'src/components/Card.astro|',
          focus,
          focusOcc: occ,
        });
        const last = sent.filter((m) => m.type === 'atom:rects').pop();
        return (last?.rects || {})[p] || [];
      };
      const TEXT = 'src/components/Card.astro|0.0.0.1';

      const second = inside(TEXT, '0.6.1');
      expect(second.length === 1, ['a path inside the open card is one box', JSON.stringify(second)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(second[0]?.y === 2210, ['and it is the card that was opened', JSON.stringify(second[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const first = inside(TEXT, '0.6.0');
      expect(first[0]?.y === 2010, ['opening the other card moves it', JSON.stringify(first[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(first.length === 1, ['still one box', JSON.stringify(first)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const root = inside('src/components/Card.astro|0.0.0', '0.6.1');
      expect(root.length === 1, ['the component root is one box too', JSON.stringify(root)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(root[0]?.y === 2200 && root[0]?.h === 100, ['around the open card', JSON.stringify(root[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });
});
