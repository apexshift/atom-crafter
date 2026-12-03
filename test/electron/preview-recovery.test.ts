// @vitest-environment node
// Getting the preview back after a compile error.
// Ported from test/preview-recovery.js

import fs from 'fs';
import path from 'path';
import http from 'http';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { createPreviewWatch } from '../../src/shell/previewRecovery.js';

const require = createRequire(import.meta.url);
type DevProbeModule = { probeUrl: (url: string) => Promise<{ ok: boolean; status: number }> };
function requireDevProbe(): DevProbeModule {
  const _m = require('../../electron/preview/devProbe.ts');
  if (typeof _m !== 'object') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as DevProbeModule;
}
const { probeUrl } = requireDevProbe();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type TimerHandle = ReturnType<typeof setTimeout>;

function manualClock() {
  let time = 0;
  const pending = new Map<TimerHandle, { at: number; fn: () => void }>();
  return {
    now: () => time,
    setTimeout(fn: () => void, ms: number): TimerHandle {
      const handle = setTimeout(() => {}, 60_000);
      pending.set(handle, { at: time + ms, fn });
      return handle;
    },
    clearTimeout(id: TimerHandle | null) {
      if (id === null) return;
      clearTimeout(id);
      pending.delete(id);
    },
    async advance(ms: number) {
      const end = time + ms;
      for (;;) {
        let nextHandle: TimerHandle | null = null;
        let nextAt = Infinity;
        for (const [handle, item] of pending) {
          if (item.at < nextAt) {
            nextAt = item.at;
            nextHandle = handle;
          }
        }
        if (nextHandle === null || nextAt > end) break;
        const item = pending.get(nextHandle);
        pending.delete(nextHandle);
        clearTimeout(nextHandle);
        if (!item) break;
        time = item.at;
        item.fn();
        await Promise.resolve();
        await Promise.resolve();
      }
      time = end;
    },
  };
}
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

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
    const addr = server.address();
    if (typeof addr !== 'object' || addr === null) throw new Error('no address');
    const base = `http://127.0.0.1:${'port' in addr ? addr.port : ''}`;
    try {
      expect((await probeUrl(`${base}/`)).ok === true, 'a served page is ok').toBe(true);
      expect((await probeUrl(`${base}/`)).status === 200, 'and reports its status').toBe(true);

      mode = 'error';
      const bad = await probeUrl(`${base}/`);
      expect(bad.ok === false, ['an error screen is not ok', JSON.stringify(bad)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(bad.status === 500, ['and reports the 500', JSON.stringify(bad)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      mode = 'redirect';
      const red = await probeUrl(`${base}/`);
      expect(red.ok === true && red.status === 200, ['a redirect is followed to what it lands on', JSON.stringify(red)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      mode = 'ok';
      expect((await probeUrl(`${base}/`)).ok === true, 'and recovering reads as ok again').toBe(true);

      await new Promise<void>((r) => server.close(() => r()));
      const gone = await probeUrl(`${base}/`);
      expect(gone.ok === false, ['an unreachable server is not ok', JSON.stringify(gone)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(gone.status === 0, ['and does not throw', JSON.stringify(gone)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      expect((await probeUrl('')).ok === false, 'a missing url is not ok').toBe(true);
      expect((await probeUrl('not a url')).ok === false, 'and neither is a nonsense one').toBe(true);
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
      expect(t.asked.length >= 1, ['a healthy preview is asked about', JSON.stringify(t.asked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(t.reloads() === 0, ['and is not reloaded', `${t.reloads()} reloads`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      for (let i = 0; i < 5; i++) {
        t.watch.poke();
        await sleep(15);
      }
      expect(t.reloads() === 0, ['and stays un-reloaded across many edits', `${t.reloads()} reloads`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    } finally {
      t.watch.stop();
    }
  });

  test('asking costs a page', async () => {
    {
      const clock = manualClock();
      const t = makeWatch([{ ok: true }], { timers: clock, quietMs: 120, settleMs: 5 });
      try {
        for (let i = 0; i < 6; i++) {
          t.watch.poke();
          await clock.advance(10);
        }
        expect(t.asked.length === 1, ['a healthy preview is asked about once, not once per edit', `${t.asked.length} asks`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        await clock.advance(120);
        t.watch.poke();
        await clock.advance(5);
        expect(t.asked.length === 2, ['and again once the quiet spell is over', `${t.asked.length} asks`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
        expect(first === 1, ['a broken preview is asked about', `${first} asks`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        t.watch.poke();
        await sleep(40);
        expect(t.asked.length === 2, ['and asked again on the next edit, quiet spell or not', `${first} → ${t.asked.length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
      expect(t.asked.length >= 3, ['a broken preview keeps being asked about', JSON.stringify(t.asked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(t.reloads() === 1, ['and is reloaded once it serves again', `${t.reloads()} reloads`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await sleep(120);
      expect(t.reloads() === 1, ['exactly once', `${t.reloads()} reloads`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
      expect(t.asked.length === settled, ['a recovered preview stops being polled', `${settled} → ${t.asked.length} asks`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
      expect(asks >= 3, ['a throwing probe counts as not serving', `${asks} asks`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(reloads === 1, ['and recovery still lands', `${reloads} reloads`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
    expect(t.asked.length === seen, ['stopping ends the polling', `${seen} → ${t.asked.length} asks after stop`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((t.watch.poke(), await sleep(40), t.asked.length === seen), ['and a poke afterwards does nothing', `${t.asked.length} asks`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('who asks the first question', () => {
    const watch = fs.readFileSync(path.join(ROOT, 'electron', 'project', 'watch.ts'), 'utf8');
    const at = watch.indexOf('watcher = fs.watch(srcDir');
    const handler = watch.slice(at, watch.indexOf('const publicDir', at));
    expect(at !== -1, 'the src watcher is still there').toBe(true);
    const poke = handler.indexOf('notePageMayHaveChanged(true)');
    const firstBranchReturn = handler.indexOf('return;', handler.indexOf('.json$'));
    expect(poke !== -1, ['a change under src says the site may have changed', handler.slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(poke !== -1 && firstBranchReturn !== -1 && poke < firstBranchReturn, ['before anything decides the kind is not interesting', `poke at ${poke}, first return at ${firstBranchReturn}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/if \(!isSelfWrite\(changed\)\) notePageMayHaveChanged\(true\);/.test(handler), ['and not for the app’s own writes, which say it themselves', handler.slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/function markSelfWrite\(p(?::\s*string)?\)(?::\s*void)?\s*\{[\s\S]{0,160}notePageMayHaveChanged\(\);/.test(watch), ['a write the app makes says it through markSelfWrite', 'an in-app write would go unannounced'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
