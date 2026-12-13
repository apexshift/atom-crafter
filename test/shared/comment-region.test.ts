// @vitest-environment jsdom
// A click that reported the comment above the thing clicked.
// Ported from test/comment-region.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ts from 'typescript';
import { COMMENT } from '../../shared/canvasProtocol.ts';
import { designHash, loadPreload } from '../loadPreload.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const FOOTER = `
  <!--atom-start:0.0--><div class="container">above</div><!--atom-end:0.0-->
  <!--atom-start:0.1-->

  <!--atom-end:0.1-->
  <!--atom-start:0.2--><div class="site-footer_fine">© 2026</div><!--atom-end:0.2-->
`;

describe('comment-region — a click that reported the comment above the thing clicked', () => {
  test('putting the markers back keeps the comment pair together', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', 'frame', 'morphClient.ts'), 'utf8');
    const start = source.indexOf('const isAnchor =');
    const end = source.indexOf('// Never looked inside.');
    // The lifted snippet is real TypeScript, so it has to be stripped before
    // `new Function` — that only ever runs JS.
    const { outputText } = ts.transpileModule(source.slice(start, end), {
      compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
    });
    const syncAnchors = new Function('document', 'COMMENT', `${outputText}\nreturn syncAnchors;`)(
      document,
      COMMENT,
    );

    const server = document.createElement('div');
    server.innerHTML = FOOTER;
    const live = document.createElement('div');
    live.innerHTML = '<div class="container">above</div><div class="site-footer_fine">© 2026</div>\n';
    document.body.append(live, server);

    syncAnchors(live, server);

    const kids = [...live.childNodes];
    const at = (data: string) => kids.findIndex((n) => n instanceof Comment && n.data === data);
    const elAt = (cls: string) => kids.findIndex((n) => n instanceof Element && n.className === cls);
    expect(at('atom-start:0.1') >= 0 && at('atom-end:0.1') >= 0, ['every marker is put back', live.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at('atom-end:0.1') === at('atom-start:0.1') + 1, ["the comment's markers stay together", live.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at('atom-end:0.1') < elAt('site-footer_fine'), ['and the element after it is outside them', live.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at('atom-start:0.2') < elAt('site-footer_fine') && at('atom-end:0.2') > elAt('site-footer_fine'), ['each element is still wrapped by its own pair', live.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(at('atom-start:0.0') < elAt('container') && at('atom-end:0.0') > elAt('container'), ['and so is the one before it', live.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test("reading them: a click on the fine print reports it, not the comment", async () => {
    designHash();
    document.body.innerHTML = `<!--atom-start:0--><footer class="site-footer">${FOOTER}</footer><!--atom-end:0-->`;
    const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
    Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: function () { return { ...NO_BOX, width: 200, height: 40, right: 200, bottom: 40 }; },
    });
    Object.defineProperty(window.Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ ...NO_BOX }),
    });

    const loaded = loadPreload(window);
    const sent = loaded.sent;
    await settle(60);

    loaded.post({ type: 'atom:design', on: true });
    loaded.post({ type: 'atom:track', paths: ['0', '0.0', '0.1', '0.2'] });
    await settle(20);

    const fine = document.querySelector('.site-footer_fine')!;
    expect(!(fine.getAttribute('data-atom-path') || '').split(' ').includes('0.1'), ["the comment's region is not stamped on the element after it", fine.getAttribute('data-atom-path')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    sent.length = 0;
    fine.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await settle(20);
    const click = sent.filter((m) => m.type === 'atom:click-node').pop();
    expect(click?.path === '0.2', ['a click on the fine print reports it', JSON.stringify(click)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const footer = document.querySelector('.site-footer')!;
    footer.innerHTML =
      '<!--atom-start:0.0--><div class="container">above</div><!--atom-end:0.0-->' +
      '<!--atom-start:0.1-->' +
      '<!--atom-start:0.2--><div class="site-footer_fine">© 2026</div><!--atom-end:0.2-->';
    document.dispatchEvent(new CustomEvent('atom:morphed'));
    await settle(20);

    const fine2 = document.querySelector('.site-footer_fine')!;
    expect(!(fine2.getAttribute('data-atom-path') || '').split(' ').includes('0.1'), ['a marker with no close claims nothing', fine2.getAttribute('data-atom-path')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    sent.length = 0;
    fine2.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await settle(20);
    const click2 = sent.filter((m) => m.type === 'atom:click-node').pop();
    expect(click2?.path === '0.2', ['so the click still reports the element that was clicked', JSON.stringify(click2)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
