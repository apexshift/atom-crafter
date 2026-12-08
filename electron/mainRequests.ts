import type { RecentsRefreshThumbRequest, SelectionCopyRequest } from '../shared/ipcContracts.ts';
import { fields, list, optional, text } from './ipcParse.ts';

export function parseNoPayload(): undefined {
  return undefined;
}

function nonEmptyText(raw: unknown, what: string): string {
  if (typeof raw !== 'string' || !raw) throw new Error(`${what} must be a non-empty string`);
  return raw;
}

export function parseRecentPath(raw: unknown): string {
  return nonEmptyText(raw, 'projectPath');
}

export function parseNextProject(raw: unknown): string | null {
  return typeof raw === 'string' && raw ? raw : null;
}

export function parseRefreshThumb(raw: unknown): RecentsRefreshThumbRequest {
  if (typeof raw === 'string') return { projectPath: parseRecentPath(raw), knownUrl: null, background: false };
  const f = fields(raw);
  const url = f['url'];
  return {
    projectPath: parseRecentPath(f['projectPath']),
    knownUrl: typeof url === 'string' && url ? url : null,
    background: !!f['background'],
  };
}

export function parseSelectionCopy(raw: unknown): SelectionCopyRequest {
  const f = fields(raw);
  const keys = list((item: unknown) => item)(f['keys'], 'keys');
  return {
    ...optional(f, 'projectPath', text),
    keys: keys.filter((key): key is string => typeof key === 'string'),
  };
}

export function parseExternalUrl(raw: unknown): string | null {
  return typeof raw === 'string' && /^https?:\/\//.test(raw) ? raw : null;
}
