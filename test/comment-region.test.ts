// @vitest-environment jsdom
// A click that reported the comment above the thing clicked.
// Ported from test/comment-region.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { designHash, loadPreload } from './loadPreload.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const FOOTER = `
  <!--avb-s:0.0--><div class="container">above</div><!--avb-e:0.0-->
  <!--avb-s:0.1-->

  <!--avb-e:0.1-->
  <!--avb-s:0.2--><div class="site-footer_fine">© 2026</div><!--avb-e:0.2-->
`;

describe('comment-region — a click that reported the comment above the thing clicked', () => {
  test('putting the markers back keeps the comment pair together', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'electron', 'morphClient.js'), 'utf8');
    const start = source.indexOf('const isAnchor =');
    const end = source.indexOf('// Never looked inside.');
    const syncAnchors = new Function(
      'document',
      `${source.slice(start, end)}\nreturn syncAnchors;`
    )(document);

    const server = document.createElement('div');
    server.innerHTML = FOOTER;
    const live = document.createElement('div');
    live.innerHTML = '<div class="container">above</div><div class="site-footer_fine">© 2026</div>\n';
    document.body.append(live, server);

    syncAnchors(live, server);

    const kids = [...live.childNodes];
    const at = (data: string) => kids.findIndex((n) => n.nodeType === 8 && (n as Comment).data === data);
    const elAt = (cls: string) => kids.findIndex((n) => n.nodeType === 1 && (n as Element).className === cls);
    check('every marker is put back', at('avb-s:0.1') >= 0 && at('avb-e:0.1') >= 0, live.innerHTML);
    check(
      "the comment's markers stay together",
      at('avb-e:0.1') === at('avb-s:0.1') + 1,
      live.innerHTML
    );
    check(
      'and the element after it is outside them',
      at('avb-e:0.1') < elAt('site-footer_fine'),
      live.innerHTML
    );
    check(
      'each element is still wrapped by its own pair',
      at('avb-s:0.2') < elAt('site-footer_fine') && at('avb-e:0.2') > elAt('site-footer_fine'),
      live.innerHTML
    );
    check(
      'and so is the one before it',
      at('avb-s:0.0') < elAt('container') && at('avb-e:0.0') > elAt('container'),
      live.innerHTML
    );
  });

  test("reading them: a click on the fine print reports it, not the comment", async () => {
    designHash();
    document.body.innerHTML = `<!--avb-s:0--><footer class="site-footer">${FOOTER}</footer><!--avb-e:0-->`;
    const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
    (window.Element.prototype as any).getBoundingClientRect = function () {
      return { ...NO_BOX, width: 200, height: 40, right: 200, bottom: 40 };
    };
    (window.Range.prototype as any).getBoundingClientRect = () => ({ ...NO_BOX });

    const loaded = loadPreload(window);
    const sent = loaded.sent;
    await settle(60);

    loaded.post({ type: 'avb:design', on: true });
    loaded.post({ type: 'avb:track', paths: ['0', '0.0', '0.1', '0.2'] });
    await settle(20);

    const fine = document.querySelector('.site-footer_fine')!;
    check(
      "the comment's region is not stamped on the element after it",
      !(fine.getAttribute('data-avb-p') || '').split(' ').includes('0.1'),
      fine.getAttribute('data-avb-p')
    );

    sent.length = 0;
    fine.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await settle(20);
    const click = sent.filter((m) => m.type === 'avb:click-node').pop();
    check('a click on the fine print reports it', click?.path === '0.2', JSON.stringify(click));

    const footer = document.querySelector('.site-footer')!;
    footer.innerHTML =
      '<!--avb-s:0.0--><div class="container">above</div><!--avb-e:0.0-->' +
      '<!--avb-s:0.1-->' +
      '<!--avb-s:0.2--><div class="site-footer_fine">© 2026</div><!--avb-e:0.2-->';
    document.dispatchEvent(new CustomEvent('avb:morphed'));
    await settle(20);

    const fine2 = document.querySelector('.site-footer_fine')!;
    check(
      'a marker with no close claims nothing',
      !(fine2.getAttribute('data-avb-p') || '').split(' ').includes('0.1'),
      fine2.getAttribute('data-avb-p')
    );
    sent.length = 0;
    fine2.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await settle(20);
    const click2 = sent.filter((m) => m.type === 'avb:click-node').pop();
    check(
      'so the click still reports the element that was clicked',
      click2?.path === '0.2',
      JSON.stringify(click2)
    );
  });
});
