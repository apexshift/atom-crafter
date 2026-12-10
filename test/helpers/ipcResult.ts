// Typed fixtures for what the renderer's `ipc` client resolves to: the same
// Result<T, IpcError> shape `invoke` builds, so a mocked call can't return a
// value the real client never would.
import type { IpcError, IpcErrorCode, Result } from '../../electron-renderer/platform/ipc';

export function ipcOk<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function ipcErr(message = 'failed', code: IpcErrorCode = 'ipc/unknown'): Result<never, IpcError> {
  return { ok: false, error: { code, message } };
}
