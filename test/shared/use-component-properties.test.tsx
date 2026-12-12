// @vitest-environment jsdom
// useComponentProperties — load lifecycle, save/conflict/error handling, and
// external-change coalescing. IO is faked; see src/panels/useComponentProperties.ts.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, vi, type Mock } from 'vitest';
import {
  useComponentProperties,
  type EditProperties,
  type ReadProperties,
  type ReadSource,
  type RenameProperty,
} from '../../electron-renderer/features/props/useComponentProperties.ts';
import type { ComponentProperties, PropertyChange } from '../../shared/componentProperties.ts';
import type { AppError, Result } from '../../shared/result.ts';

const PROJECT = '/proj';
const FILE = '/proj/src/components/Button.astro';
const SOURCE = '---\ninterface Props {\n  title: string;\n}\n---\n<h1>{title}</h1>';

function props(overrides: Partial<ComponentProperties> = {}): ComponentProperties {
  return {
    props: [{ name: 'title', type: 'string', optional: false, readonly: false, editing: 'editable' }],
    frontmatter: 'interface Props {\n  title: string;\n}',
    advanced: false,
    ...overrides,
  };
}

function renderHook<T>(hook: () => T) {
  const result: { current: T } = { current: undefined! };
  function Harness() {
    result.current = hook();
    return null;
  }
  const container = document.createElement('div');
  const root: Root = createRoot(container);
  act(() => {
    root.render(React.createElement(Harness));
  });
  return {
    result,
    unmount() {
      act(() => {
        root.unmount();
      });
    },
  };
}

type MountOpts = {
  projectPath?: string | null;
  file?: string | null;
  readProperties?: Mock<ReadProperties>;
  readSource?: Mock<ReadSource>;
  editProperties?: Mock<EditProperties>;
  renameProperty?: Mock<RenameProperty>;
  flushPendingWrites?: () => Promise<void>;
  onWritten?: () => void;
};

async function mount(opts: MountOpts = {}) {
  const readProperties = opts.readProperties ?? vi.fn<ReadProperties>(async () => props());
  const readSource = opts.readSource ?? vi.fn<ReadSource>(async () => SOURCE);
  const editProperties =
    opts.editProperties ?? vi.fn<EditProperties>(async () => ({ ok: true, value: props() }));
  const renameProperty = opts.renameProperty;
  const listeners: Array<(files: string[]) => void> = [];
  const onFilesChanged = (cb: (files: string[]) => void) => {
    listeners.push(cb);
    return () => {
      const i = listeners.indexOf(cb);
      if (i >= 0) listeners.splice(i, 1);
    };
  };

  const view = renderHook(() =>
    useComponentProperties({
      projectPath: opts.projectPath === undefined ? PROJECT : opts.projectPath,
      file: opts.file === undefined ? FILE : opts.file,
      readProperties,
      readSource,
      editProperties,
      renameProperty,
      onFilesChanged,
      flushPendingWrites: opts.flushPendingWrites,
      onWritten: opts.onWritten,
    })
  );
  await act(async () => {});
  return { ...view, readProperties, readSource, editProperties, renameProperty, listeners };
}

describe('useComponentProperties — load', () => {
  test('reads props and source on mount and settles into ready', async () => {
    const { result, readProperties, readSource } = await mount();
    expect(readProperties).toHaveBeenCalledWith(PROJECT, FILE);
    expect(readSource).toHaveBeenCalledWith(PROJECT, FILE);
    expect(result.current.status).toBe('ready');
    expect(result.current.data?.props).toHaveLength(1);
    expect(result.current.error).toBeNull();
  });

  test('surfaces a read failure as an error status', async () => {
    const readProperties = vi.fn<ReadProperties>(async () => {
      throw new Error('boom');
    });
    const { result } = await mount({ readProperties });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('boom');
  });

  test('stays loading with no data when there is no file open', async () => {
    const { result, readProperties } = await mount({ file: null });
    expect(result.current.status).toBe('loading');
    expect(result.current.data).toBeNull();
    expect(readProperties).not.toHaveBeenCalled();
  });
});

describe('useComponentProperties — save', () => {
  test('sends the current source as the optimistic lock and updates data on success', async () => {
    const editProperties = vi.fn<EditProperties>(
      async () => ({
        ok: true,
        value: props({ props: [{ name: 'title', type: 'string', optional: false, readonly: false, editing: 'editable' }, { name: 'count', type: 'number', optional: true, readonly: false, editing: 'editable' }] }),
      })
    );
    const { result, editProperties: ep } = await mount({ editProperties });
    const change: PropertyChange = { kind: 'save', name: 'count', type: 'number', optional: true };

    let ok = false;
    await act(async () => {
      ok = await result.current.save(change);
    });

    expect(ok).toBe(true);
    expect(ep).toHaveBeenCalledWith(PROJECT, FILE, SOURCE, change);
    expect(result.current.data?.props).toHaveLength(2);
    expect(result.current.busy).toBe(false);
  });

  test('re-reads the source after a successful save so the next save locks on the new text', async () => {
    let call = 0;
    const readSource = vi.fn<ReadSource>(async () => (call++ === 0 ? SOURCE : SOURCE + '\n'));
    const editProperties = vi.fn<EditProperties>(async () => ({ ok: true, value: props() }));
    const { result, editProperties: ep } = await mount({ readSource, editProperties });

    await act(async () => {
      await result.current.save({ kind: 'remove', name: 'title' });
    });
    await act(async () => {
      await result.current.save({ kind: 'remove', name: 'title' });
    });

    expect(ep).toHaveBeenNthCalledWith(1, PROJECT, FILE, SOURCE, { kind: 'remove', name: 'title' });
    expect(ep).toHaveBeenNthCalledWith(2, PROJECT, FILE, SOURCE + '\n', { kind: 'remove', name: 'title' });
  });

  test('a conflict error surfaces the message and triggers a fresh read', async () => {
    const editProperties = vi.fn<EditProperties>(
      async () => ({
        ok: false,
        error: { code: 'conflict', message: 'This component changed on disk. Reload before saving.' },
      })
    );
    const { result, readProperties } = await mount({ editProperties });
    readProperties.mockClear();

    let ok = true;
    await act(async () => {
      ok = await result.current.save({ kind: 'remove', name: 'title' });
    });

    expect(ok).toBe(false);
    expect(result.current.error).toMatch(/changed on disk/);
    expect(readProperties).toHaveBeenCalledTimes(1);
  });

  test('an in-use delete error surfaces inline without reloading', async () => {
    const editProperties = vi.fn<EditProperties>(
      async () => ({
        ok: false,
        error: { code: 'in-use', message: 'This property is still referenced.' },
      })
    );
    const { result, readProperties } = await mount({ editProperties });
    readProperties.mockClear();

    let ok = true;
    await act(async () => {
      ok = await result.current.save({ kind: 'remove', name: 'title' });
    });

    expect(ok).toBe(false);
    expect(result.current.error).toMatch(/still referenced/);
    expect(readProperties).not.toHaveBeenCalled();
  });

  test('a successful save tells the host the file was written (#1270)', async () => {
    const onWritten = vi.fn();
    const { result } = await mount({ onWritten });

    await act(async () => {
      await result.current.save({ kind: 'save', name: 'heading', type: 'string', optional: true });
    });

    expect(onWritten).toHaveBeenCalledTimes(1);
  });

  test('a refused save does not report a write (#1270)', async () => {
    const onWritten = vi.fn();
    const editProperties = vi.fn<EditProperties>(async () => ({
      ok: false,
      error: { code: 'in-use', message: 'This property is still referenced.' },
    }));
    const { result } = await mount({ editProperties, onWritten });

    await act(async () => {
      await result.current.save({ kind: 'remove', name: 'title' });
    });

    expect(onWritten).not.toHaveBeenCalled();
  });

  test('busy is true only while the save is in flight', async () => {
    let resolveEdit!: (r: Result<ComponentProperties, AppError>) => void;
    const editProperties = vi.fn<EditProperties>(
      () => new Promise<Result<ComponentProperties, AppError>>((resolve) => { resolveEdit = resolve; })
    );
    const { result } = await mount({ editProperties });

    let savePromise!: Promise<boolean>;
    act(() => {
      savePromise = result.current.save({ kind: 'remove', name: 'title' });
    });
    expect(result.current.busy).toBe(true);

    await act(async () => {
      resolveEdit({ ok: true, value: props() });
      await savePromise;
    });
    expect(result.current.busy).toBe(false);
  });

  test('flushPendingWrites runs before the edit is sent', async () => {
    const order: string[] = [];
    const flushPendingWrites = vi.fn(async () => {
      order.push('flush');
    });
    const editProperties = vi.fn<EditProperties>(async () => {
      order.push('edit');
      return { ok: true, value: props() };
    });
    const { result } = await mount({ editProperties, flushPendingWrites });
    // Initial load also flushes — isolate the save-path ordering.
    order.length = 0;

    await act(async () => {
      await result.current.save({ kind: 'remove', name: 'title' });
    });

    expect(order).toEqual(['flush', 'edit']);
  });

  test('flushPendingWrites runs before the initial read (#397)', async () => {
    const order: string[] = [];
    const flushPendingWrites = vi.fn(async () => {
      order.push('flush');
    });
    const readProperties = vi.fn<ReadProperties>(async () => {
      order.push('read');
      return props();
    });
    const readSource = vi.fn<ReadSource>(async () => {
      order.push('source');
      return SOURCE;
    });
    await mount({ readProperties, readSource, flushPendingWrites });
    expect(order[0]).toBe('flush');
    expect(order).toContain('read');
    expect(order).toContain('source');
  });
});

describe('useComponentProperties — rename (#274)', () => {
  test('sends the current source as the optimistic lock and updates data on success', async () => {
    const renameProperty = vi.fn<RenameProperty>(
      async () => ({
        ok: true,
        value: props({ props: [{ name: 'heading', type: 'string', optional: false, readonly: false, editing: 'editable' }] }),
      })
    );
    const { result } = await mount({ renameProperty });

    let ok = false;
    await act(async () => {
      ok = await result.current.rename({ from: 'title', to: 'heading' });
    });

    expect(ok).toBe(true);
    expect(renameProperty).toHaveBeenCalledWith(PROJECT, FILE, SOURCE, { from: 'title', to: 'heading' });
    expect(result.current.data?.props[0].name).toBe('heading');
  });

  test('a successful rename tells the host the file was written (#1270)', async () => {
    const onWritten = vi.fn();
    const renameProperty = vi.fn<RenameProperty>(async () => ({ ok: true, value: props() }));
    const { result } = await mount({ renameProperty, onWritten });

    await act(async () => {
      await result.current.rename({ from: 'title', to: 'heading' });
    });

    expect(onWritten).toHaveBeenCalledTimes(1);
  });

  test('a conflict error surfaces the message and triggers a fresh read, same as save', async () => {
    const renameProperty = vi.fn<RenameProperty>(
      async () => ({
        ok: false,
        error: { code: 'conflict', message: 'This component changed on disk. Reload before saving.' },
      })
    );
    const { result, readProperties } = await mount({ renameProperty });
    readProperties.mockClear();

    let ok = true;
    await act(async () => {
      ok = await result.current.rename({ from: 'title', to: 'heading' });
    });

    expect(ok).toBe(false);
    expect(result.current.error).toMatch(/changed on disk/);
    expect(readProperties).toHaveBeenCalledTimes(1);
  });

  test('a collision error surfaces inline without reloading', async () => {
    const renameProperty = vi.fn<RenameProperty>(
      async () => ({
        ok: false,
        error: { code: 'collision', message: '"heading" is already used on a call site of this component.' },
      })
    );
    const { result, readProperties } = await mount({ renameProperty });
    readProperties.mockClear();

    let ok = true;
    await act(async () => {
      ok = await result.current.rename({ from: 'title', to: 'heading' });
    });

    expect(ok).toBe(false);
    expect(result.current.error).toMatch(/already used/);
    expect(readProperties).not.toHaveBeenCalled();
  });

  test('resolves false without calling anything when no renameProperty was wired', async () => {
    const { result } = await mount();

    let ok = true;
    await act(async () => {
      ok = await result.current.rename({ from: 'title', to: 'heading' });
    });

    expect(ok).toBe(false);
  });
});

describe('useComponentProperties — external changes', () => {
  test('a matching fs change reloads the panel', async () => {
    const { result, listeners, readProperties } = await mount();
    readProperties.mockClear();

    await act(async () => {
      listeners.forEach((cb) => cb([FILE]));
      await Promise.resolve();
    });

    expect(readProperties).toHaveBeenCalledTimes(1);
  });

  test('an unrelated fs change is ignored', async () => {
    const { listeners, readProperties } = await mount();
    readProperties.mockClear();

    await act(async () => {
      listeners.forEach((cb) => cb(['/proj/src/components/Other.astro']));
      await Promise.resolve();
    });

    expect(readProperties).not.toHaveBeenCalled();
  });

  test('external refresh does not flush pending writes (#397)', async () => {
    const order: string[] = [];
    const flushPendingWrites = vi.fn(async () => {
      order.push('flush');
    });
    const readProperties = vi.fn<ReadProperties>(async () => {
      order.push('read');
      return props();
    });
    const { listeners } = await mount({ readProperties, flushPendingWrites });
    order.length = 0;
    flushPendingWrites.mockClear();

    await act(async () => {
      listeners.forEach((cb) => cb([FILE]));
      await Promise.resolve();
    });

    expect(flushPendingWrites).not.toHaveBeenCalled();
    expect(order).toEqual(['read']);
  });

  test('revision bumps when external refresh sees a different source (#397)', async () => {
    let sourceCall = 0;
    const readSource = vi.fn<ReadSource>(async () =>
      sourceCall++ === 0 ? SOURCE : `${SOURCE}\n<!-- external -->`
    );
    const { result, listeners } = await mount({ readSource });
    expect(result.current.revision).toBe(0);

    await act(async () => {
      listeners.forEach((cb) => cb([FILE]));
      await Promise.resolve();
    });

    expect(result.current.revision).toBe(1);
  });

  test('revision stays put when external refresh sees the same source (#397)', async () => {
    const { result, listeners } = await mount();
    expect(result.current.revision).toBe(0);

    await act(async () => {
      listeners.forEach((cb) => cb([FILE]));
      await Promise.resolve();
    });

    expect(result.current.revision).toBe(0);
  });

  test('a change that lands mid-save is coalesced into a reload once the save settles', async () => {
    let resolveEdit!: (r: Result<ComponentProperties, AppError>) => void;
    const editProperties = vi.fn<EditProperties>(
      () => new Promise<Result<ComponentProperties, AppError>>((resolve) => { resolveEdit = resolve; })
    );
    const { result, listeners, readProperties } = await mount({ editProperties });
    readProperties.mockClear();

    let savePromise!: Promise<boolean>;
    act(() => {
      savePromise = result.current.save({ kind: 'remove', name: 'title' });
    });

    act(() => {
      listeners.forEach((cb) => cb([FILE]));
    });
    // Still mid-save: the coalesced change must not have reloaded yet.
    expect(readProperties).not.toHaveBeenCalled();

    await act(async () => {
      resolveEdit({ ok: true, value: props() });
      await savePromise;
    });

    expect(readProperties).toHaveBeenCalledTimes(1);
  });
});

describe('useComponentProperties — file switched mid-save', () => {
  const FILE_B = '/proj/src/components/Card.astro';

  test("a stale save's result does not clobber a different file's data once selection has moved on", async () => {
    let resolveEditA!: (r: Result<ComponentProperties, AppError>) => void;
    const editPropertiesA = vi.fn<EditProperties>(
      () => new Promise<Result<ComponentProperties, AppError>>((resolve) => { resolveEditA = resolve; })
    );
    const readPropertiesA = vi.fn<ReadProperties>(async () => props());
    const readSourceA = vi.fn<ReadSource>(async () => SOURCE);
    const bProps = props({ props: [{ name: 'label', type: 'string', optional: true, readonly: false, editing: 'editable' }] });
    const readPropertiesB = vi.fn<ReadProperties>(async () => bProps);
    const readSourceB = vi.fn<ReadSource>(async () => SOURCE + '\nB');
    const editPropertiesB = vi.fn<EditProperties>(async () => ({ ok: true, value: bProps }));

    const result: { current: ReturnType<typeof useComponentProperties> } = { current: undefined! };
    function Harness({ file }: { file: string }) {
      const readProperties = file === FILE ? readPropertiesA : readPropertiesB;
      const readSource = file === FILE ? readSourceA : readSourceB;
      const editProperties = file === FILE ? editPropertiesA : editPropertiesB;
      result.current = useComponentProperties({
        projectPath: PROJECT,
        file,
        readProperties,
        readSource,
        editProperties,
        onFilesChanged: () => () => {},
      });
      return null;
    }

    const container = document.createElement('div');
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(Harness, { file: FILE }));
    });

    let savePromise!: Promise<boolean>;
    act(() => {
      savePromise = result.current.save({ kind: 'remove', name: 'title' });
    });
    expect(result.current.busy).toBe(true);

    // Selection moves to a different file while A's save is still pending.
    await act(async () => {
      root.render(React.createElement(Harness, { file: FILE_B }));
    });
    expect(result.current.data?.props.map((p) => p.name)).toEqual(['label']);
    expect(result.current.busy).toBe(false); // B's own load, not A's save

    // A's save now resolves — it must not overwrite B's data or busy state.
    await act(async () => {
      resolveEditA({ ok: true, value: props({ props: [] }) });
      await savePromise;
    });

    expect(result.current.data?.props.map((p) => p.name)).toEqual(['label']);
    expect(result.current.busy).toBe(false);

    act(() => {
      root.unmount();
    });
  });
});
