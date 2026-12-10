// @vitest-environment node
// Code-dock Apply (#723): on an editable page the dock is the source of truth.
// Apply writes raw, re-reads the model, records one undo command, bumps the
// history tick and patches the canvas. Goes through the use-case with fake
// read/writeRaw — the compositor is not mounted.

import { describe, expect, test, vi } from 'vitest';
import { applyDockSource, type ApplyDockSourceDeps } from '../../electron-renderer/features/pages/use-cases/applyDockSource.ts';
import type { EditorPageState } from '../../electron-renderer/features/pages/usePageModel.ts';
import type { UndoCommand } from '../../engine/page/history.ts';
import type { PageModel } from '../../engine/page/pageModel.ts';
import type { Result } from '../../shared/result.ts';
import type { IpcError } from '../../electron-renderer/platform/ipc.ts';
import { decodePageRead, type PageRead } from '../../electron-renderer/platform/pageRepo.ts';
import type { PageWriteRawRequest, PageWriteRawResult } from '../../shared/ipcContracts.ts';
import { parseDigest } from '../../shared/domain/paths.ts';

type ReadRes = Result<PageRead, IpcError>;
type WriteRes = Result<PageWriteRawResult, IpcError>;

function sampleDigest() {
  const parsed = parseDigest('ab'.repeat(32));
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}
const fail = (message: string): { ok: false; error: IpcError } => ({ ok: false, error: { code: 'page/unknown', message } });

const PATH = '/p/src/pages/index.astro';

// A tiny fake "parser": the model is derived from the source so a test can
// check the re-read model matches what was written.
function modelOf(source: string): PageModel {
  return { nodes: [], imports: [], extraFrontmatter: source };
}

function harness(initial: { source: string; editable?: boolean; dirty?: boolean; format?: string }) {
  const disk = new Map<string, string>([[PATH, initial.source]]);
  const editable = initial.editable ?? true;
  let state: EditorPageState = editable
    ? { editable: true, path: PATH, source: initial.source, model: { ...modelOf(initial.source), ...(initial.format ? { format: initial.format } : {}) }, dirty: initial.dirty ?? false }
    : { editable: false, path: PATH, source: initial.source, dirty: false };
  const commands: UndoCommand[] = [];
  const calls: string[] = [];
  const read = vi.fn(async (p: string): Promise<ReadRes> => {
    calls.push(`read:${p}`);
    const source = disk.get(p);
    if (source == null) return fail('missing');
    return { ok: true, value: decodePageRead({ editable: true, source, model: modelOf(source) }) };
  });
  const writeRaw = vi.fn(async ({ pagePath, source }: PageWriteRawRequest): Promise<WriteRes> => {
    calls.push(`writeRaw:${source}`);
    disk.set(pagePath, source);
    return { ok: true, value: { ok: true, digest: sampleDigest() } };
  });
  const deps = {
    getPageState: () => state,
    pageRepo: { read, writeRaw },
    setSource: vi.fn(),
    cancelPendingSave: vi.fn(() => { calls.push('cancelPendingSave'); }),
    flushSave: vi.fn(async () => {}),
    pushCommand: vi.fn((cmd: UndoCommand) => { commands.push(cmd); }),
    bumpHistoryTick: vi.fn(),
    setPageState: vi.fn((s: EditorPageState) => { calls.push('setPageState'); state = s; }),
    patchCanvas: vi.fn(() => { calls.push('patchCanvas'); }),
    showToast: vi.fn(),
  } satisfies ApplyDockSourceDeps & { flushSave: unknown };
  return { deps, disk, commands, calls, state: () => state };
}

describe('applyDockSource — editable page', () => {
  test('writes raw, re-reads, records one command, bumps tick, patches canvas', async () => {
    const h = harness({ source: '<h1>old</h1>' });
    await applyDockSource(h.deps, '<h1>new</h1>');

    expect(h.disk.get(PATH)).toBe('<h1>new</h1>');
    expect(h.deps.pageRepo.writeRaw).toHaveBeenCalledWith({ pagePath: PATH, source: '<h1>new</h1>', baseDigest: null });
    expect(h.commands).toHaveLength(1);
    expect(h.deps.bumpHistoryTick).toHaveBeenCalled();
    expect(h.deps.patchCanvas).toHaveBeenCalled();
    expect(h.deps.setSource).not.toHaveBeenCalled();
  });

  test('the re-read model matches the written source and is clean', async () => {
    const h = harness({ source: 'a' });
    await applyDockSource(h.deps, 'b');
    const s = h.state();
    expect(s?.source).toBe('b');
    expect(s?.model).toEqual(modelOf('b'));
    expect(s?.dirty).toBe(false);
    expect(s?.path).toBe(PATH);
  });

  test('undo writes the previous source back and re-reads; redo re-applies', async () => {
    const h = harness({ source: 'a' });
    await applyDockSource(h.deps, 'b');
    const cmd = h.commands[0]!;

    await cmd.undo();
    expect(h.disk.get(PATH)).toBe('a');
    expect(h.state()?.model).toEqual(modelOf('a'));
    expect(h.state()?.source).toBe('a');

    await cmd.redo();
    expect(h.disk.get(PATH)).toBe('b');
    expect(h.state()?.model).toEqual(modelOf('b'));
  });

  // #757: the canvas is patched in place (not remounted) once the re-read
  // state is in — on Apply, undo and redo alike.
  test('apply, undo and redo patch the canvas after the re-read state lands', async () => {
    const h = harness({ source: 'a' });
    const steps = [
      () => applyDockSource(h.deps, 'b'),
      () => h.commands[0]!.undo(),
      () => h.commands[0]!.redo(),
    ];
    for (const step of steps) {
      h.deps.patchCanvas.mockClear();
      h.calls.length = 0;
      await step();
      expect(h.deps.patchCanvas).toHaveBeenCalledTimes(1);
      const at = (c: string) => h.calls.lastIndexOf(c);
      expect(at('setPageState')).toBeGreaterThan(h.calls.findLastIndex((c) => c.startsWith('read:')));
      expect(at('patchCanvas')).toBeGreaterThan(at('setPageState'));
    }
  });

  test('undo takes the previous source from disk, not the stale in-memory copy', async () => {
    const h = harness({ source: 'stale' });
    h.disk.set(PATH, 'on-disk');
    await applyDockSource(h.deps, 'b');
    await h.commands[0]!.undo();
    expect(h.disk.get(PATH)).toBe('on-disk');
  });

  test('never flush-saves; cancels the pending tree save before writing', async () => {
    const h = harness({ source: 'a', dirty: true });
    await applyDockSource(h.deps, 'b');
    expect(h.deps.flushSave).not.toHaveBeenCalled();
    expect(h.calls.indexOf('cancelPendingSave')).toBeLessThan(h.calls.indexOf('writeRaw:b'));
    // A later save sees a clean state, so it cannot re-serialise the old tree.
    expect(h.state()?.dirty).toBe(false);
  });

  test('undo after switching pages writes the file but leaves the open page alone', async () => {
    const h = harness({ source: 'a' });
    await applyDockSource(h.deps, 'b');
    const other: EditorPageState = { editable: true, path: '/p/src/pages/other.astro', model: modelOf('x'), dirty: false };
    h.deps.setPageState(other);
    h.deps.setPageState.mockClear();

    await h.commands[0]!.undo();
    expect(h.disk.get(PATH)).toBe('a');
    expect(h.deps.setPageState).not.toHaveBeenCalled();
    expect(h.state()).toBe(other);
  });

  test('a failed write toasts and records nothing', async () => {
    const h = harness({ source: 'a' });
    h.deps.pageRepo.writeRaw.mockResolvedValueOnce(fail('disk full'));
    await applyDockSource(h.deps, 'b');
    expect(h.commands).toHaveLength(0);
    expect(h.deps.showToast).toHaveBeenCalledWith(expect.stringContaining('disk full'), 'error');
    expect(h.state()?.source).toBe('a');
  });

  test('a failed undo write throws so the history toasts it', async () => {
    const h = harness({ source: 'a' });
    await applyDockSource(h.deps, 'b');
    h.deps.pageRepo.writeRaw.mockResolvedValueOnce(fail('locked'));
    await expect(h.commands[0]!.undo()).rejects.toThrow('locked');
  });

  test('applying the same source still writes but records no command', async () => {
    const h = harness({ source: 'a' });
    await applyDockSource(h.deps, 'a');
    expect(h.commands).toHaveLength(0);
  });
});

describe('applyDockSource — non-editable page', () => {
  test('falls back to setSource without writing raw', async () => {
    const h = harness({ source: '# md', editable: false });
    await applyDockSource(h.deps, '# md2');
    expect(h.deps.setSource).toHaveBeenCalledWith('# md2');
    expect(h.deps.pageRepo.writeRaw).not.toHaveBeenCalled();
    expect(h.deps.pushCommand).not.toHaveBeenCalled();
  });

  test('markdown-format model falls back to setSource', async () => {
    const h = harness({ source: '# md', format: 'md' });
    await applyDockSource(h.deps, '# md2');
    expect(h.deps.setSource).toHaveBeenCalledWith('# md2');
    expect(h.deps.pageRepo.writeRaw).not.toHaveBeenCalled();
  });
});
