// Grouped undo closures produced by engine-backed breakpoint actions (#214).
// IPC is stubbed; the before/after file map is what ⌘Z restores.

import { afterEach, describe, expect, test, vi } from 'vitest';
import postcss from 'postcss';
import { runDeleteBreakpoint, runMediaAffectingUpdate, runSetBase } from '../../electron-renderer/features/style-panel/breakpoints/runBreakpointAction.ts';
import {
  deleteBreakpoint,
  reorderBreakpoints,
  setBaseBreakpoint,
  updateBreakpoint,
} from '../../electron-renderer/features/style-panel/breakpoints/breakpointEditing.ts';
import { makeStyleRepo } from '../../electron-renderer/platform/styleRepo.ts';
import {
  applyModelToRoot,
  emptyStyleModel,
  getModelValue,
  readModelFromRoot,
  setModelValue,
} from '../../electron-renderer/features/style-panel/lib/style-model';
import { breakpointDefsFrom, mediaAttributionChanged } from '../../electron-renderer/features/style-panel/lib/native-styles';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import { parseDigest } from '../../shared/domain/paths.ts';
import { bp } from '../helpers/breakpoints';

const DEFAULT_DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS);

function sampleDigest() {
  const parsed = parseDigest('cd'.repeat(32));
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}

const BASE = bp('desktop');
const TABLET = bp('tablet');

const harness = vi.hoisted(() => ({
  files: new Map<string, string>(),
  writes: [] as Array<{ path: string; css: string }>,
  persisted: [] as unknown[],
  listModelFilesOk: true,
  writeFileFailPath: null as string | null,
}));

vi.mock('../../electron-renderer/platform/ipc', () => ({
  ipc: {
    breakpoints: {
      listModelFiles: async () =>
        harness.listModelFilesOk
          ? {
              ok: true as const,
              value: {
                files: [...harness.files.keys()].map((path) => ({
                  path,
                  rel: path,
                  name: path.split('/').pop()!,
                  kind: path.endsWith('.astro') ? 'astro' : 'css',
                })),
              },
            }
          : { ok: false as const, error: { code: 'breakpoints/unknown', message: 'scan failed' } },
      write: async (payload: unknown) => {
        harness.persisted.push(payload);
        return { ok: true as const, value: { ok: true } };
      },
    },
  },
}));

const fakeStyleRepo = makeStyleRepo({
  listFiles: async () => ({ ok: true as const, value: { files: [] } }),
  listAstroFiles: async () => ({ ok: true as const, value: { files: [] } }),
  readFile: async (filePath: string) => ({
    ok: true as const,
    value: { css: harness.files.get(filePath) ?? '', digest: sampleDigest() },
  }),
  writeFile: async ({ filePath, css }: { filePath: string; css: string; baseDigest: string | null }) => {
    if (harness.writeFileFailPath && filePath === harness.writeFileFailPath) {
      return { ok: false as const, error: { code: 'style/unknown' as const, message: 'disk full' } };
    }
    harness.writes.push({ path: filePath, css });
    harness.files.set(filePath, css);
    return { ok: true as const, value: { ok: true as const, digest: sampleDigest() } };
  },
});

afterEach(() => {
  harness.files.clear();
  harness.writes.length = 0;
  harness.persisted.length = 0;
  harness.listModelFilesOk = true;
  harness.writeFileFailPath = null;
});

function seedCss(): string {
  const model = emptyStyleModel();
  setModelValue(model, '.hero', BASE, '', 'color', { value: 'red', important: false });
  setModelValue(model, '.hero', TABLET, '', 'color', { value: 'blue', important: false });
  const root = postcss.parse('');
  applyModelToRoot(root, model, DEFAULT_DEFS);
  return root.toString();
}

describe('runDeleteBreakpoint — grouped undo', () => {
  test('one undo restores every touched file exactly', async () => {
    const path = '/proj/src/a.css';
    const original = seedCss();
    harness.files.set(path, original);
    const current = DEFAULT_BREAKPOINTS;
    const next = deleteBreakpoint(current, TABLET);
    const result = await runDeleteBreakpoint(current, next, TABLET, { styleRepo: fakeStyleRepo });
    expect(result.command).not.toBeNull();
    expect(getModelValue(readModelFromRoot(postcss.parse(harness.files.get(path)!), DEFAULT_DEFS), '.hero', TABLET, '', 'color')).toBeUndefined();

    await result.command!.undo();
    expect(harness.files.get(path)).toBe(original);
    expect(getModelValue(readModelFromRoot(postcss.parse(harness.files.get(path)!), DEFAULT_DEFS), '.hero', TABLET, '', 'color')).toEqual({
      value: 'blue',
      important: false,
    });
  });
});

describe('runSetBase — toast + recompile', () => {
  test('emits a toast and rewrites wider tiers to min-width', async () => {
    const path = '/proj/src/a.css';
    harness.files.set(path, seedCss());
    const current = DEFAULT_BREAKPOINTS;
    const next = setBaseBreakpoint(current, bp('mobile-portrait'));
    const result = await runSetBase(current, next, 'Mobile portrait', { styleRepo: fakeStyleRepo });
    expect(result.toast?.msg).toMatch(/Base changed to Mobile portrait/);
    expect(harness.files.get(path)!).toContain('(min-width: 768px)');
  });
});

describe('runMediaAffectingUpdate — width / reorder recompile (#793)', () => {
  test('width change rewrites model @media and keeps values; undo restores both', async () => {
    const path = '/proj/src/a.css';
    const original = seedCss();
    harness.files.set(path, original);
    expect(original).toContain('(max-width: 991px)');

    const current = DEFAULT_BREAKPOINTS;
    const next = updateBreakpoint(current, TABLET, { maxWidth: 800 });
    const result = await runMediaAffectingUpdate(current, next, { styleRepo: fakeStyleRepo });
    expect(harness.files.get(path)!).toContain('(max-width: 800px)');
    expect(harness.files.get(path)!).not.toContain('(max-width: 991px)');
    expect(getModelValue(readModelFromRoot(postcss.parse(harness.files.get(path)!), breakpointDefsFrom(next)), '.hero', TABLET, '', 'color')).toEqual({
      value: 'blue',
      important: false,
    });
    expect(result.toast?.msg).toMatch(/Updated compiled styles/);
    expect(result.command).not.toBeNull();

    await result.command!.undo();
    expect(harness.files.get(path)).toBe(original);
    expect(harness.persisted.at(-1)).toEqual({ breakpoints: current });
  });

  test('reorder that changes min-width rewrites model media; undo restores both', async () => {
    // Base at mobile-portrait so finite-width wider tiers compile as min-width
    // bands — swapping tablet ↔ mobile-landscape changes neighbor media only.
    const current = setBaseBreakpoint(DEFAULT_BREAKPOINTS, bp('mobile-portrait'));
    const defs = breakpointDefsFrom(current);
    const model = emptyStyleModel();
    setModelValue(model, '.hero', BASE, '', 'color', { value: 'red', important: false });
    setModelValue(model, '.hero', TABLET, '', 'color', { value: 'blue', important: false });
    const root = postcss.parse('');
    applyModelToRoot(root, model, defs);
    const original = root.toString();
    const path = '/proj/src/a.css';
    harness.files.set(path, original);
    expect(original).toContain('(min-width: 768px)'); // tablet before swap

    const next = reorderBreakpoints(current, 1, 2); // tablet ↔ mobile-landscape
    expect(mediaAttributionChanged(current, next)).toBe(true);

    const result = await runMediaAffectingUpdate(current, next, { styleRepo: fakeStyleRepo });
    expect(harness.files.get(path)!).toContain('(min-width: 480px)'); // tablet's new neighbor
    expect(getModelValue(readModelFromRoot(postcss.parse(harness.files.get(path)!), breakpointDefsFrom(next)), '.hero', TABLET, '', 'color')).toEqual({
      value: 'blue',
      important: false,
    });
    expect(result.command).not.toBeNull();

    await result.command!.undo();
    expect(harness.files.get(path)).toBe(original);
    expect(harness.persisted.at(-1)).toEqual({ breakpoints: current });
  });
});

describe('runSetBase — fail closed (#792)', () => {
  test('listModelFiles failure throws and never persists breakpoints', async () => {
    harness.files.set('/proj/src/a.css', seedCss());
    harness.listModelFilesOk = false;
    const current = DEFAULT_BREAKPOINTS;
    const next = setBaseBreakpoint(current, bp('mobile-portrait'));
    await expect(runSetBase(current, next, 'Mobile portrait', { styleRepo: fakeStyleRepo })).rejects.toThrow(/scan failed|list|model/i);
    expect(harness.persisted).toHaveLength(0);
  });

  test('CSS write failure throws, does not persist, and restores prior CSS', async () => {
    const path = '/proj/src/a.css';
    const original = seedCss();
    harness.files.set(path, original);
    harness.writeFileFailPath = path;
    const current = DEFAULT_BREAKPOINTS;
    const next = setBaseBreakpoint(current, bp('mobile-portrait'));
    await expect(runSetBase(current, next, 'Mobile portrait', { styleRepo: fakeStyleRepo })).rejects.toThrow(/disk full[\s\S]*could not be restored/i);
    expect(harness.persisted).toHaveLength(0);
    expect(harness.files.get(path)).toBe(original);
  });
});
