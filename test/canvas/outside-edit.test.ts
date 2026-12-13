// @vitest-environment jsdom
// An edit made outside the app.
// Ported from test/outside-edit.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { setCanvasFrame, tellCanvas, type CanvasFrame } from '../../electron-renderer/app/canvas/canvasQuery.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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
      const fetchStub: typeof fetch = async () => {
        fetches++;
        return new Response(served, { status: 200 });
      };
      window.fetch = fetchStub;
      globalThis.fetch = fetchStub;
      await import('../../frame/morphClient.ts');
      await settle(30);
    });

    test('the canvas takes a baseline of the server’s rendering', () => {
      expect(fetches === 1, ['the canvas takes a baseline of the server’s rendering', `${fetches} fetches`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a page told to patch shows what the file says now', async () => {
      const say = async (message: Record<string, unknown>) => {
        window.dispatchEvent(new MessageEvent('message', { data: message }));
        await settle(40);
      };

      served = PAGE('two');
      await say({ type: 'atom:patch-now' });
      expect(document.getElementById('probe')?.textContent === 'probe two', ['a page told to patch shows what the file says now', document.getElementById('probe')?.textContent].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(fetches === 2, ['without reloading anything', `${fetches} fetches`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await say({ type: 'atom:patch-now' });
      expect(document.getElementById('probe')?.textContent === 'probe two', ['asking again when nothing changed leaves the page alone', document.getElementById('probe')?.textContent].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      served = PAGE('three');
      await say({ type: 'something-else' });
      expect(document.getElementById('probe')?.textContent === 'probe two', ['and a message that is not this one is not this one', document.getElementById('probe')?.textContent].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a class the file adds to body reaches the live body', async () => {
      document.body.classList.add('client-added');
      served = PAGE('three').replace('<body>', '<body class="verify">');
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'atom:patch-now' } }));
      await settle(40);
      expect(document.body.classList.contains('verify')).toBe(true);
      expect(document.body.classList.contains('client-added')).toBe(true);
    });
  });

  test('a word to the canvas that needs no answer', () => {
    const posted: Record<string, unknown>[] = [];
    const stub: CanvasFrame = { postMessage: (m: unknown) => { if (typeof m === 'object' && m !== null) posted.push(m as Record<string, unknown>); } };
    setCanvasFrame(stub);
    expect(tellCanvas({ type: 'atom:patch-now' }) === true, 'what the app says reaches the frame').toBe(true);
    expect(posted[0]?.type === 'atom:patch-now', ['as the message the client is listening for', JSON.stringify(posted)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    setCanvasFrame(null);
    expect(tellCanvas({ type: 'atom:patch-now' }) === false, 'and with no frame it says so rather than throwing').toBe(true);
  });

  test('who says it, and when', () => {
    const watch = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'project', 'watch.ts'), 'utf8');
    expect(/if \(!isSelfWrite\(changed\)\) notePageMayHaveChanged\(true\);/.test(watch), ['a change the app did not make is marked as coming from outside', 'the app cannot tell an outside edit from its own'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/setOwnWriteListener\(\(\) => notePageMayHaveChanged\(\)\)/.test(watch), ['and the app’s own writes are not', 'every keystroke would ask the canvas for a fetch of its own'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/pageChangeExternal = pageChangeExternal \|\| external;/.test(watch), ['the flag survives the debounce that batches them', 'an outside edit batched with an app write loses the flag'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const recovery = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'app', 'previewRecovery.ts'), 'utf8');
    const recoveryHook = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-renderer', 'app', 'usePreviewRecovery.ts'), 'utf8');
    expect(/if \(isRecord\(d\) && d\.external\) onExternalWrite\?\.\(\)/.test(recovery) && /onExternalWrite: \(\) => tellCanvas\(\{ type: MSG\.patchNow \}\)/.test(recoveryHook), ['the app tells the canvas about an outside edit', 'nothing reaches the canvas when the socket is quiet'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const morph = fs.readFileSync(path.join(__dirname, '..', '..', 'frame', 'morphClient.ts'), 'utf8');
    expect(/import\.meta\.hot\.on\(EVENT\.pageChanged, update\)/.test(morph), ['and the client still listens to the socket as well', 'the fast path is gone'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
