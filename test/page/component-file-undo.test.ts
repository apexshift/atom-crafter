// @vitest-environment node
// Convert-to-component undo/redo file policy (#724): one command covers the
// markup and the created file; the file is removed only when it is still
// exactly what we wrote and nothing else imports it. Fake repo, no compositor.

import { describe, expect, test, vi } from 'vitest';
import {
  withComponentFile,
  type ComponentFileUndoDeps,
  type CreatedComponentFile,
} from '../../electron-renderer/page/use-cases/componentFileUndo.ts';
import type { UndoCommand } from '../../electron-renderer/page/history.ts';
import { parseDigest } from '../../shared/domain/paths.ts';

const FILE: CreatedComponentFile = {
  path: '/p/src/components/Hero.astro',
  rel: 'src/components/Hero.astro',
  name: 'Hero',
  text: '<section>hi</section>\n',
  hostPath: '/p/src/pages/index.astro',
};

type Usage = { rel: string; path: string };

function sampleDigest() {
  const parsed = parseDigest('ab'.repeat(32));
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}

function harness(opts: { files?: Record<string, string>; usage?: Usage[] | Error } = {}) {
  const files: Record<string, string> = { [FILE.path]: FILE.text, ...opts.files };
  const markup: string[] = [];
  const toasts: string[] = [];
  const rescan = vi.fn(async () => {});
  const deps: ComponentFileUndoDeps = {
    pageRepo: {
      read: async (p: string) =>
        p in files
          ? { ok: true, value: { editable: false, source: files[p] } }
          : { ok: false, error: { code: 'page/unknown', message: `ENOENT: no such file or directory, open '${p}'` } },
      writeRaw: async ({ pagePath, source }) => {
        files[pagePath] = source;
        return { ok: true, value: { ok: true, digest: sampleDigest() } };
      },
      delete: async (p: string) => {
        delete files[p];
        return { ok: true, value: { ok: true } };
      },
    },
    usage: async () => {
      const u = opts.usage ?? [];
      if (u instanceof Error) return { ok: false, error: { message: u.message } };
      const list = u.map((f) => ({ ...f, kind: 'page' as const, count: 1 }));
      return { ok: true, value: { files: list, total: list.length } };
    },
    showToast: (msg) => toasts.push(msg),
    rescan,
  };
  const base: UndoCommand = {
    label: 'convert',
    undo: () => void markup.push('original'),
    redo: () => void markup.push('instance'),
  };
  const cmd = withComponentFile(deps, FILE, base);
  return { cmd, files, markup, toasts, rescan };
}

describe('withComponentFile — undo', () => {
  test('contents match and nothing else imports it: restores markup and deletes the file', async () => {
    const h = harness();
    await h.cmd.undo();
    expect(h.markup).toEqual(['original']);
    expect(FILE.path in h.files).toBe(false);
    expect(h.toasts).toEqual([]);
    expect(h.rescan).toHaveBeenCalled();
  });

  test('contents match but another file imports it: keeps the file and toasts', async () => {
    const h = harness({ usage: [{ rel: 'src/pages/about.astro', path: '/p/src/pages/about.astro' }] });
    await h.cmd.undo();
    expect(h.markup).toEqual(['original']);
    expect(h.files[FILE.path]).toBe(FILE.text);
    expect(h.toasts).toHaveLength(1);
    expect(h.toasts[0]).toMatch(/Kept src\/components\/Hero\.astro/);
  });

  test.each([
    { name: 'not imported elsewhere', usage: [] },
    { name: 'imported elsewhere', usage: [{ rel: 'src/pages/about.astro', path: '/p/src/pages/about.astro' }] },
  ])('contents differ ($name): keeps the user edits and toasts', async ({ usage }) => {
    const edited = '<section>mine</section>\n';
    const h = harness({ files: { [FILE.path]: edited }, usage });
    await h.cmd.undo();
    expect(h.markup).toEqual(['original']);
    expect(h.files[FILE.path]).toBe(edited);
    expect(h.toasts).toHaveLength(1);
    expect(h.toasts[0]).toMatch(/Kept src\/components\/Hero\.astro/);
  });

  test('the host page still holding the instance on disk does not count as an importer', async () => {
    // Undo restores the host markup in memory; its save may not have landed yet.
    const h = harness({ usage: [{ rel: 'src/pages/index.astro', path: FILE.hostPath }] });
    await h.cmd.undo();
    expect(FILE.path in h.files).toBe(false);
    expect(h.toasts).toEqual([]);
  });

  test('when usage cannot be checked, keeps the file and toasts', async () => {
    const h = harness({ usage: new Error('scan failed') });
    await h.cmd.undo();
    expect(h.files[FILE.path]).toBe(FILE.text);
    expect(h.toasts[0]).toMatch(/Kept/);
  });

  test('file already gone: restores markup without a toast', async () => {
    const h = harness();
    delete h.files[FILE.path];
    await h.cmd.undo();
    expect(h.markup).toEqual(['original']);
    expect(h.toasts).toEqual([]);
  });
});

describe('withComponentFile — redo', () => {
  test('file missing: recreates it with the original bytes, then restores the instance', async () => {
    const h = harness();
    await h.cmd.undo();
    expect(FILE.path in h.files).toBe(false);
    await h.cmd.redo();
    expect(h.files[FILE.path]).toBe(FILE.text);
    expect(h.markup).toEqual(['original', 'instance']);
  });

  test('file exists: leaves it as is and restores the instance', async () => {
    const edited = '<section>mine</section>\n';
    const h = harness({ files: { [FILE.path]: edited } });
    await h.cmd.undo();
    await h.cmd.redo();
    expect(h.files[FILE.path]).toBe(edited);
    expect(h.markup).toEqual(['original', 'instance']);
  });
});
