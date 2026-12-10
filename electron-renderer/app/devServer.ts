// consumer: preview start, diagnose, and dev-server log subscriptions (#699)
import { cleanError } from './cleanError.ts';
import type { DevDiag, DevStatus } from '../client/workspace/useWorkspaceStore.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object';
}

function isDevDiag(value: unknown): value is DevDiag {
  return isRecord(value);
}

export type StartPreviewResult =
  | { ok: true; value: unknown }
  | { ok: false; error: { message: string } };

export type DiagnoseResult =
  | { ok: true; value: unknown }
  | { ok: false; error: { message: string } };

export type DevWorkspace = {
  setDevStatus: (s: DevStatus) => void;
  setDevUrl: (url: string | null) => void;
  setTrailingSlash: (s: string) => void;
  setDevLog: (log: string) => void;
  setDevDiag: (diag: DevDiag | null) => void;
  setBusy: (msg: string | null) => void;
  appendDevLog: (chunk: string) => void;
};

export type StartPreviewDeps = {
  startServer: (projectPath: string) => Promise<StartPreviewResult>;
  diagnose: () => void;
  showToast: (msg: string, kind?: string) => void;
  refreshThumb: (payload: { projectPath: string; url: string; background: boolean }) => void;
  later?: (fn: () => void, ms: number) => void;
  workspace: Pick<
    DevWorkspace,
    'setDevStatus' | 'setDevUrl' | 'setTrailingSlash' | 'setDevLog' | 'setDevDiag' | 'setBusy'
  >;
};

export async function startPreview(deps: StartPreviewDeps, projectPath: string): Promise<void> {
  const ws = deps.workspace;
  ws.setDevStatus('starting');
  const result = await deps.startServer(projectPath);
  if (!result.ok) {
    ws.setDevStatus('off');
    ws.setBusy(null);
    deps.showToast('Preview failed to start — see the log in the preview area.', 'error');
    ws.setDevLog(cleanError(new Error(result.error.message)));
    deps.diagnose();
    return;
  }
  const value = isRecord(result.value) ? result.value : {};
  const url = typeof value.url === 'string' ? value.url : '';
  const external = Boolean(value.external);
  const resolved = typeof value.trailingSlash === 'string' ? value.trailingSlash : undefined;
  ws.setDevUrl(url);
  if (resolved) ws.setTrailingSlash(resolved);
  ws.setDevStatus('on');
  ws.setDevDiag(null);
  if (external) {
    deps.showToast(
      `Reusing the dev server already running for this project (${url}) — canvas outlines need the app's own server, so stop that one to enable them.`,
      'info',
    );
  }
  const later = deps.later ?? ((fn: () => void, ms: number) => {
    setTimeout(fn, ms);
  });
  later(() => {
    deps.refreshThumb({ projectPath, url, background: true });
  }, 6000);
}

export type DiagnoseDevDeps = {
  getProjectPath: () => string | undefined;
  diagnose: (projectPath: string) => Promise<DiagnoseResult>;
  setDevDiag: (diag: DevDiag | null) => void;
};

export async function diagnoseDev(deps: DiagnoseDevDeps): Promise<void> {
  const p = deps.getProjectPath();
  if (!p) return;
  const r = await deps.diagnose(p);
  if (!r.ok || !isDevDiag(r.value)) {
    deps.setDevDiag(null);
    return;
  }
  deps.setDevDiag(r.value);
}

export type DevEventSource = {
  onProgress: (cb: (data: unknown) => void) => () => void;
  onExit: (cb: (data: unknown) => void) => () => void;
  onLog: (cb: (chunk: unknown) => void) => () => void;
};

export function subscribeDevEvents(
  source: DevEventSource,
  handlers: { workspace: DevWorkspace; diagnose: () => void },
): () => void {
  const { workspace: ws, diagnose } = handlers;
  const offProgress = source.onProgress((data: unknown) => {
    const message = isRecord(data) ? data.message : undefined;
    ws.setBusy(typeof message === 'string' ? message : null);
  });
  const offExit = source.onExit((data: unknown) => {
    const log = isRecord(data) && typeof data.log === 'string' ? data.log : null;
    ws.setDevStatus('off');
    ws.setDevUrl(null);
    if (log) ws.setDevLog(log);
    diagnose();
  });
  const offLog = source.onLog((chunk) => {
    ws.appendDevLog(typeof chunk === 'string' ? chunk : String(chunk));
  });
  return () => {
    offProgress();
    offExit();
    offLog();
  };
}
