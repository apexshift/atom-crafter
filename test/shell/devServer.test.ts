// @vitest-environment node
// Preview start, diagnose, and log subscriptions (#699). Injected
// collaborators; tests never load the compositor.

import { describe, expect, test, vi } from 'vitest';
import {
  diagnoseDev,
  startPreview,
  subscribeDevEvents,
} from '../../electron-renderer/shell/devServer.ts';
import { attachPreviewRecovery } from '../../electron-renderer/shell/previewRecovery.ts';

function workspace() {
  return {
    setDevStatus: vi.fn<(s: 'off' | 'starting' | 'on') => void>(),
    setDevUrl: vi.fn<(url: string | null) => void>(),
    setTrailingSlash: vi.fn<(s: string) => void>(),
    setDevLog: vi.fn<(log: string) => void>(),
    setDevDiag: vi.fn<(diag: { kind?: string } | null) => void>(),
    setBusy: vi.fn<(msg: string | null) => void>(),
    appendDevLog: vi.fn<(chunk: string) => void>(),
  };
}

describe('startPreview', () => {
  test('records a start failure in the log and diagnoses', async () => {
    const ws = workspace();
    const diagnose = vi.fn();
    const showToast = vi.fn<(msg: string, kind?: string) => void>();
    await startPreview(
      {
        startServer: async () => ({
          ok: false as const,
          error: { message: 'Error invoking remote method \'dev:start\': Error: EADDRINUSE' },
        }),
        diagnose,
        showToast,
        refreshThumb: vi.fn(),
        later: vi.fn(),
        workspace: ws,
      },
      '/proj',
    );
    expect(ws.setDevStatus.mock.calls.map((c) => c[0])).toEqual(['starting', 'off']);
    expect(ws.setBusy).toHaveBeenCalledWith(null);
    expect(showToast).toHaveBeenCalledWith(
      'Preview failed to start — see the log in the preview area.',
      'error',
    );
    expect(ws.setDevLog).toHaveBeenCalledWith('EADDRINUSE');
    expect(diagnose).toHaveBeenCalledTimes(1);
    expect(ws.setDevUrl).not.toHaveBeenCalled();
  });

  test('turns the preview on and schedules a thumbnail refresh', async () => {
    const ws = workspace();
    const later = vi.fn<(fn: () => void, ms: number) => void>();
    const refreshThumb = vi.fn();
    const showToast = vi.fn<(msg: string, kind?: string) => void>();
    await startPreview(
      {
        startServer: async () => ({
          ok: true as const,
          value: { url: 'http://127.0.0.1:4321', trailingSlash: 'always' },
        }),
        diagnose: vi.fn(),
        showToast,
        refreshThumb,
        later,
        workspace: ws,
      },
      '/proj',
    );
    expect(ws.setDevStatus.mock.calls.map((c) => c[0])).toEqual(['starting', 'on']);
    expect(ws.setDevUrl).toHaveBeenCalledWith('http://127.0.0.1:4321');
    expect(ws.setTrailingSlash).toHaveBeenCalledWith('always');
    expect(ws.setDevDiag).toHaveBeenCalledWith(null);
    expect(showToast).not.toHaveBeenCalled();
    expect(later).toHaveBeenCalledWith(expect.any(Function), 6000);
    later.mock.calls[0]?.[0]();
    expect(refreshThumb).toHaveBeenCalledWith({
      projectPath: '/proj',
      url: 'http://127.0.0.1:4321',
      background: true,
    });
  });

  test('warns when reusing an already-running server', async () => {
    const ws = workspace();
    const showToast = vi.fn<(msg: string, kind?: string) => void>();
    await startPreview(
      {
        startServer: async () => ({
          ok: true as const,
          value: { url: 'http://127.0.0.1:4321', external: true },
        }),
        diagnose: vi.fn(),
        showToast,
        refreshThumb: vi.fn(),
        later: vi.fn(),
        workspace: ws,
      },
      '/proj',
    );
    expect(showToast).toHaveBeenCalledWith(
      'Reusing the dev server already running for this project (http://127.0.0.1:4321) — canvas outlines need the app\'s own server, so stop that one to enable them.',
      'info',
    );
  });
});

describe('diagnoseDev', () => {
  test('does nothing without a project path', async () => {
    const setDevDiag = vi.fn();
    await diagnoseDev({
      getProjectPath: () => undefined,
      diagnose: async () => ({ ok: true as const, value: { kind: 'node' } }),
      setDevDiag,
    });
    expect(setDevDiag).not.toHaveBeenCalled();
  });

  test('stores a successful diagnosis', async () => {
    const setDevDiag = vi.fn();
    await diagnoseDev({
      getProjectPath: () => '/proj',
      diagnose: async () => ({ ok: true as const, value: { kind: 'missing-node' } }),
      setDevDiag,
    });
    expect(setDevDiag).toHaveBeenCalledWith({ kind: 'missing-node' });
  });

  test('clears the diagnosis when the probe fails', async () => {
    const setDevDiag = vi.fn();
    await diagnoseDev({
      getProjectPath: () => '/proj',
      diagnose: async () => ({ ok: false as const, error: { message: 'gone' } }),
      setDevDiag,
    });
    expect(setDevDiag).toHaveBeenCalledWith(null);
  });
});

describe('subscribeDevEvents', () => {
  test('appends log chunks and diagnoses on exit', () => {
    const listeners: {
      progress?: (data: unknown) => void;
      exit?: (data: unknown) => void;
      log?: (chunk: unknown) => void;
    } = {};
    const ws = workspace();
    const diagnose = vi.fn();
    const off = subscribeDevEvents(
      {
        onProgress: (cb) => {
          listeners.progress = cb;
          return () => {
            listeners.progress = undefined;
          };
        },
        onExit: (cb) => {
          listeners.exit = cb;
          return () => {
            listeners.exit = undefined;
          };
        },
        onLog: (cb) => {
          listeners.log = cb;
          return () => {
            listeners.log = undefined;
          };
        },
      },
      { workspace: ws, diagnose },
    );
    listeners.progress?.({ message: 'installing' });
    listeners.log?.('chunk');
    listeners.exit?.({ log: 'died' });
    expect(ws.setBusy).toHaveBeenCalledWith('installing');
    expect(ws.appendDevLog).toHaveBeenCalledWith('chunk');
    expect(ws.setDevStatus).toHaveBeenCalledWith('off');
    expect(ws.setDevUrl).toHaveBeenCalledWith(null);
    expect(ws.setDevLog).toHaveBeenCalledWith('died');
    expect(diagnose).toHaveBeenCalledTimes(1);
    off();
    expect(listeners.progress).toBeUndefined();
  });
});

describe('attachPreviewRecovery', () => {
  test('does not watch when there is no preview URL', () => {
    const onMaybeChanged = vi.fn();
    const stop = attachPreviewRecovery({
      devUrl: null,
      getLivePath: () => '/',
      canProbe: () => true,
      probePage: async () => ({ ok: true as const, value: { ok: true } }),
      onRecover: vi.fn(),
      onMaybeChanged,
      onExternalWrite: vi.fn(),
      onStylesWrite: vi.fn(),
    });
    expect(onMaybeChanged).not.toHaveBeenCalled();
    stop();
  });

  test('pokes the watch and forwards disk-change hints', () => {
    let listener: ((d: unknown) => void) | undefined;
    const onExternalWrite = vi.fn();
    const onStylesWrite = vi.fn();
    const stop = attachPreviewRecovery({
      devUrl: 'http://127.0.0.1:4321',
      getLivePath: () => '/about',
      canProbe: () => true,
      probePage: async () => ({ ok: true as const, value: { ok: true } }),
      onRecover: vi.fn(),
      onMaybeChanged: (cb) => {
        listener = cb;
        return () => {
          listener = undefined;
        };
      },
      onExternalWrite,
      onStylesWrite,
    });
    listener?.({ external: true, styles: true });
    expect(onExternalWrite).toHaveBeenCalledTimes(1);
    expect(onStylesWrite).toHaveBeenCalledTimes(1);
    stop();
    expect(listener).toBeUndefined();
  });
});
