// @vitest-environment jsdom
// An edit made outside the app.
// Ported from test/outside-edit.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { setCanvasFrame, tellCanvas } from '../src/canvasQuery.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const settle = (ms = 20) => new Promise<void>((r) => setTimeout(r, ms));

const PAGE = (word: string) =>
  `<!doctype html><html><head><title>t</title></head><body>` +
  `<h1 id="probe">probe ${word}</h1></body></html>`;

describe('outside-edit — an edit the app did not make', () => {
  describe('the canvas patches when it is asked to', () => {
    let served = PAGE('one');
    let fetches = 0;

    beforeAll(async () => {
      document.head.innerHTML = '<title>t</title>';
      document.body.innerHTML = '<h1 id="probe">probe one</h1>';
      served = PAGE('one');
      fetches = 0;
      const fetchStub = (async () => {
        fetches++;
        return { ok: true, status: 200, text: async () => served } as Response;
      }) as typeof fetch;
      window.fetch = fetchStub;
      globalThis.fetch = fetchStub;
      await import('../electron/morphClient.js');
      await settle(30);
    });

    test('the canvas takes a baseline of the server’s rendering', () => {
      check('the canvas takes a baseline of the server’s rendering', fetches === 1, `${fetches} fetches`);
    });

    test('a page told to patch shows what the file says now', async () => {
      const say = async (message: any) => {
        window.dispatchEvent(new MessageEvent('message', { data: message }));
        await settle(40);
      };

      served = PAGE('two');
      await say({ type: 'avb:patch-now' });
      check(
        'a page told to patch shows what the file says now',
        document.getElementById('probe')?.textContent === 'probe two',
        document.getElementById('probe')?.textContent
      );
      check('without reloading anything', fetches === 2, `${fetches} fetches`);

      await say({ type: 'avb:patch-now' });
      check(
        'asking again when nothing changed leaves the page alone',
        document.getElementById('probe')?.textContent === 'probe two',
        document.getElementById('probe')?.textContent
      );

      served = PAGE('three');
      await say({ type: 'something-else' });
      check(
        'and a message that is not this one is not this one',
        document.getElementById('probe')?.textContent === 'probe two',
        document.getElementById('probe')?.textContent
      );
    });
  });

  test('a word to the canvas that needs no answer', () => {
    const posted: any[] = [];
    setCanvasFrame({ postMessage: (m: any) => posted.push(m) } as any);
    check('what the app says reaches the frame', tellCanvas({ type: 'avb:patch-now' }) === true);
    check('as the message the client is listening for', posted[0]?.type === 'avb:patch-now', JSON.stringify(posted));
    setCanvasFrame(null);
    check('and with no frame it says so rather than throwing', tellCanvas({ type: 'avb:patch-now' }) === false);
  });

  test('who says it, and when', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
    check(
      'a change the app did not make is marked as coming from outside',
      /if \(!\(mine && Date\.now\(\) - mine < 1000\)\) notePageMayHaveChanged\(true\);/.test(main),
      'the app cannot tell an outside edit from its own'
    );
    check(
      'and the app’s own writes are not',
      /function markSelfWrite\(p\) \{[\s\S]*?notePageMayHaveChanged\(\);/.test(main),
      'every keystroke would ask the canvas for a fetch of its own'
    );
    check(
      'the flag survives the debounce that batches them',
      /pageChangeExternal = pageChangeExternal \|\| external;/.test(main),
      'an outside edit batched with an app write loses the flag'
    );

    const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.jsx'), 'utf8');
    check(
      'the app tells the canvas about an outside edit',
      /if \(d\?\.external\) tellCanvas\(\{ type: 'avb:patch-now' \}\);/.test(app),
      'nothing reaches the canvas when the socket is quiet'
    );
    const morph = fs.readFileSync(path.join(__dirname, '..', 'electron', 'morphClient.js'), 'utf8');
    check(
      'and the client still listens to the socket as well',
      /import\.meta\.hot\.on\('avb:page-changed', update\)/.test(morph),
      'the fast path is gone'
    );
  });
});
