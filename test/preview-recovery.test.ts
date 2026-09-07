// @vitest-environment node
// Getting the preview back after a compile error.
// Ported from test/preview-recovery.js

import fs from 'fs';
import path from 'path';
import http from 'http';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { createPreviewWatch } from '../src/previewRecovery.js';

const require = createRequire(import.meta.url);
const { probeUrl } = require('../electron/devProbe.js') as {
  probeUrl: (url: string) => Promise<{ ok: boolean; status: number }>;
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('preview-recovery — getting the preview back after a compile error', () => {
  test('the probe, against a server that really answers', async () => {
    let mode = 'ok';
    const server = http.createServer((req, res) => {
      if (req.url === '/landed') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html><body>landed</body></html>');
        return;
      }
      if (mode === 'error') {
        res.writeHead(500, { 'Content-Type': 'text/html' });
        res.end(`<html><body>${'x'.repeat(50000)}</body></html>`);
        return;
      }
      if (mode === 'redirect') {
        res.writeHead(302, { Location: '/landed' });
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body>the page</body></html>');
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as any).port}`;
    try {
      check('a served page is ok', (await probeUrl(`${base}/`)).ok === true);
      check('and reports its status', (await probeUrl(`${base}/`)).status === 200);

      mode = 'error';
      const bad = await probeUrl(`${base}/`);
      check('an error screen is not ok', bad.ok === false, JSON.stringify(bad));
      check('and reports the 500', bad.status === 500, JSON.stringify(bad));

      mode = 'redirect';
      const red = await probeUrl(`${base}/`);
      check('a redirect is followed to what it lands on', red.ok === true && red.status === 200, JSON.stringify(red));

      mode = 'ok';
      check('and recovering reads as ok again', (await probeUrl(`${base}/`)).ok === true);

      await new Promise<void>((r) => server.close(() => r()));
      const gone = await probeUrl(`${base}/`);
      check('an unreachable server is not ok', gone.ok === false, JSON.stringify(gone));
      check('and does not throw', gone.status === 0, JSON.stringify(gone));

      check('a missing url is not ok', (await probeUrl('')).ok === false);
      check('and neither is a nonsense one', (await probeUrl('not a url')).ok === false);
    } finally {
      await new Promise<void>((r) => server.close(() => r())).catch(() => {});
    }
  });

  const makeWatch = (answers: { ok: boolean }[], extra: Record<string, unknown> = {}) => {
    const asked: { ok: boolean }[] = [];
    let reloads = 0;
    const watch = createPreviewWatch({
      probe: async () => {
        const next = answers.length > 1 ? answers.shift()! : answers[0];
        asked.push(next);
        return next;
      },
      onRecover: () => {
        reloads++;
      },
      retryMs: 20,
      settleMs: 5,
      quietMs: 120,
      ...extra,
    });
    return { watch, asked, reloads: () => reloads };
  };

  test('an ordinary edit: nothing was broken, so nothing reloads', async () => {
    const t = makeWatch([{ ok: true }]);
    try {
      t.watch.poke();
      await sleep(80);
      check('a healthy preview is asked about', t.asked.length >= 1, JSON.stringify(t.asked));
      check('and is not reloaded', t.reloads() === 0, `${t.reloads()} reloads`);
      for (let i = 0; i < 5; i++) {
        t.watch.poke();
        await sleep(15);
      }
      check('and stays un-reloaded across many edits', t.reloads() === 0, `${t.reloads()} reloads`);
    } finally {
      t.watch.stop();
    }
  });

  test('asking costs a page', async () => {
    {
      const t = makeWatch([{ ok: true }]);
      try {
        for (let i = 0; i < 6; i++) {
          t.watch.poke();
          await sleep(10);
        }
        await sleep(60);
        check('a healthy preview is asked about once, not once per edit', t.asked.length === 1, `${t.asked.length} asks`);
        await sleep(140);
        t.watch.poke();
        await sleep(40);
        check('and again once the quiet spell is over', t.asked.length === 2, `${t.asked.length} asks`);
      } finally {
        t.watch.stop();
      }
    }
    {
      const t = makeWatch([{ ok: false }], { retryMs: 5000 });
      try {
        t.watch.poke();
        await sleep(40);
        const first = t.asked.length;
        check('a broken preview is asked about', first === 1, `${first} asks`);
        t.watch.poke();
        await sleep(40);
        check(
          'and asked again on the next edit, quiet spell or not',
          t.asked.length === 2,
          `${first} → ${t.asked.length}`
        );
      } finally {
        t.watch.stop();
      }
    }
  });

  test('broken, then fixed', async () => {
    const t = makeWatch([{ ok: false }, { ok: false }, { ok: true }]);
    try {
      t.watch.poke();
      await sleep(200);
      check('a broken preview keeps being asked about', t.asked.length >= 3, JSON.stringify(t.asked));
      check('and is reloaded once it serves again', t.reloads() === 1, `${t.reloads()} reloads`);
      await sleep(120);
      check('exactly once', t.reloads() === 1, `${t.reloads()} reloads`);
    } finally {
      t.watch.stop();
    }
  });

  test('it gives up asking when it recovers', async () => {
    const t = makeWatch([{ ok: false }, { ok: true }]);
    try {
      t.watch.poke();
      await sleep(120);
      const settled = t.asked.length;
      await sleep(150);
      check('a recovered preview stops being polled', t.asked.length === settled, `${settled} → ${t.asked.length} asks`);
    } finally {
      t.watch.stop();
    }
  });

  test('a probe that throws', async () => {
    let reloads = 0;
    let asks = 0;
    const watch = createPreviewWatch({
      probe: async () => {
        asks++;
        if (asks < 3) throw new Error('no server');
        return { ok: true };
      },
      onRecover: () => {
        reloads++;
      },
      retryMs: 20,
      settleMs: 5,
    });
    try {
      watch.poke();
      await sleep(200);
      check('a throwing probe counts as not serving', asks >= 3, `${asks} asks`);
      check('and recovery still lands', reloads === 1, `${reloads} reloads`);
    } finally {
      watch.stop();
    }
  });

  test('stopping means stopping', async () => {
    const t = makeWatch([{ ok: false }]);
    t.watch.poke();
    await sleep(60);
    const seen = t.asked.length;
    t.watch.stop();
    await sleep(120);
    check('stopping ends the polling', t.asked.length === seen, `${seen} → ${t.asked.length} asks after stop`);
    check(
      'and a poke afterwards does nothing',
      (t.watch.poke(), await sleep(40), t.asked.length === seen),
      `${t.asked.length} asks`
    );
  });

  test('who asks the first question', () => {
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    const at = main.indexOf('watcher = fs.watch(srcDir');
    const handler = main.slice(at, main.indexOf('// Watch public/ too', at));
    check('the src watcher is still there', at !== -1);
    const poke = handler.indexOf('notePageMayHaveChanged(true)');
    const firstBranchReturn = handler.indexOf('return;', handler.indexOf('.json$'));
    check('a change under src says the site may have changed', poke !== -1, handler.slice(0, 300));
    check(
      'before anything decides the kind is not interesting',
      poke !== -1 && firstBranchReturn !== -1 && poke < firstBranchReturn,
      `poke at ${poke}, first return at ${firstBranchReturn}`
    );
    check(
      'and not for the app’s own writes, which say it themselves',
      /if \(!\(mine && Date\.now\(\) - mine < 1000\)\) notePageMayHaveChanged\(true\);/.test(handler),
      handler.slice(0, 400)
    );
    check(
      'a write the app makes says it through markSelfWrite',
      /function markSelfWrite\(p\) \{[\s\S]{0,160}notePageMayHaveChanged\(\);/.test(main),
      'an in-app write would go unannounced'
    );
  });
});
