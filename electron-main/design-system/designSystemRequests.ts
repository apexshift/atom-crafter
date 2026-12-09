import type { DesignSystemWritePayload } from '../../shared/ipcContracts.ts';
import { fields, text } from '../ipcParse.ts';

export function parseNoPayload(): undefined {
  return undefined;
}

export function parseEntitledProjectPath(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

export function parseDesignSystemWrite(raw: unknown): DesignSystemWritePayload {
  const f = fields(raw);
  const css = text(f['css'], 'css');
  const settings = f['settings'];
  if (typeof settings !== 'object' || settings === null) throw new Error('settings must be an object');
  return { settings, css };
}
