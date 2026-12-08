import type {
  TerminalClipboardImageRequest,
  TerminalCloseRequest,
  TerminalResizeRequest,
  TerminalStartRequest,
} from '../../shared/ipcContracts.ts';
import { fields, finite, text } from '../ipcParse.ts';

export function parseTerminalStart(raw: unknown): TerminalStartRequest {
  const f = fields(raw);
  const autoLaunch = f['autoLaunch'];
  return {
    id: text(f['id'], 'id'),
    cwd: text(f['cwd'], 'cwd'),
    autoLaunch: typeof autoLaunch === 'string' ? autoLaunch : '',
  };
}

export function parseTerminalResize(raw: unknown): TerminalResizeRequest {
  const f = fields(raw);
  return { id: text(f['id'], 'id'), cols: finite(f['cols'], 'cols'), rows: finite(f['rows'], 'rows') };
}

export function parseTerminalClose(raw: unknown): TerminalCloseRequest {
  return { id: text(fields(raw)['id'], 'id') };
}

function imageBytes(raw: unknown): Uint8Array {
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (ArrayBuffer.isView(raw)) return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  if (Array.isArray(raw)) return Uint8Array.from(raw.filter((n): n is number => typeof n === 'number'));
  return new Uint8Array(0);
}

export function parseTerminalClipboardImage(raw: unknown): TerminalClipboardImageRequest {
  const f = fields(raw);
  const mime = f['mime'];
  return { bytes: imageBytes(f['bytes']), ...(typeof mime === 'string' ? { mime } : {}) };
}
