// Grouped undo closures produced by engine-backed breakpoint actions (#214).
// IPC is stubbed; the before/after file map is what ⌘Z restores.

import { afterEach, describe, expect, test, vi } from 'vitest';
import postcss from 'postcss';
import { runDeleteBreakpoint, runSetBase } from '../src/breakpoints/runBreakpointAction.ts';
import { makeStyleRepo } from '../src/repos/styleRepo.ts';
import {
  applyModelToRoot,
  emptyStyleModel,
  getModelValue,
  readModelFromRoot,
  setModelValue,
} from '../src/style-panel/lib/style-model';
import { breakpointDefsFrom } from '../src/style-panel/lib/native-styles';
import { DEFAULT_BREAKPOINTS } from '../shared/breakpoints.ts';

const DEFAULT_DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS);
import { deleteBreakpoint, setBaseBreakpoint } from '../src/breakpoints/breakpointEditing.ts';
import { bp } from './helpers/breakpoints'

const BASE = bp('desktop');
const TABLET = bp('tablet');

const files = new Map<string, string>();
const writes: Array<{ path: string; css: string }> = [];

vi.mock('../src/ipc/ipc', () => ({
  ipc: {
    breakpoints: {
      listModelFiles: async () => ({
        ok: true,
        value: {
          files: [...files.keys()].map((path) => ({
            path,
            rel: path,
            name: path.split('/').pop()!,
            kind: path.endsWith('.astro') ? 'astro' : 'css',
          })),
        },
      }),
      write: async () => ({ ok: true, value: { ok: true } }),
    },
  },
}));

const fakeStyleRepo = makeStyleRepo({
  listFiles: async () => ({ ok: true as const, value: { files: [] } }),
  listAstroFiles: async () => ({ ok: true as const, value: { files: [] } }),
  readFile: async (filePath: string) => ({
    ok: true as const,
    value: { css: files.get(filePath) ?? '' },
  }),
  writeFile: async ({ filePath, css }: { filePath: string; css: string }) => {
    writes.push({ path: filePath, css });
    files.set(filePath, css);
    return { ok: true as const, value: { ok: true } };
  },
});

afterEach(() => {
  files.clear();
  writes.length = 0;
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
    files.set(path, original);
    const current = DEFAULT_BREAKPOINTS;
    const next = deleteBreakpoint(current, TABLET);
    const result = await runDeleteBreakpoint(current, next, TABLET, { styleRepo: fakeStyleRepo });
    expect(result.command).not.toBeNull();
    expect(getModelValue(readModelFromRoot(postcss.parse(files.get(path)!), DEFAULT_DEFS), '.hero', TABLET, '', 'color')).toBeUndefined();

    await result.command!.undo();
    expect(files.get(path)).toBe(original);
    expect(getModelValue(readModelFromRoot(postcss.parse(files.get(path)!), DEFAULT_DEFS), '.hero', TABLET, '', 'color')).toEqual({
      value: 'blue',
      important: false,
    });
  });
});

describe('runSetBase — toast + recompile', () => {
  test('emits a toast and rewrites wider tiers to min-width', async () => {
    const path = '/proj/src/a.css';
    files.set(path, seedCss());
    const current = DEFAULT_BREAKPOINTS;
    const next = setBaseBreakpoint(current, bp('mobile-portrait'));
    const result = await runSetBase(current, next, 'Mobile portrait', { styleRepo: fakeStyleRepo });
    expect(result.toast?.msg).toMatch(/Base changed to Mobile portrait/);
    expect(files.get(path)!).toContain('(min-width: 768px)');
  });
});
