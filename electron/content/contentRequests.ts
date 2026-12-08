import type {
  ContentConfigRequest,
  ContentCreateEntryRequest,
  ContentDeleteEntryRequest,
  ContentEntryEdit,
  ContentEntryWrite,
  ContentLocator,
  ContentNameRequest,
  ContentRenameRequest,
  ContentSampleEntryRequest,
  ContentValidateRequest,
} from '../../shared/ipcContracts.ts';
import { fields, isFields, list, optional, projectPath, text, type Fields, type Read } from '../ipcParse.ts';

function filledText<K extends string>(f: Fields, key: K): { [P in K]?: string } {
  const out: { [P in K]?: string } = {};
  const value = f[key];
  if (value) out[key] = text(value, key);
  return out;
}

const pathKey: Read<string | number> = (raw, what) => {
  if (typeof raw === 'string' || typeof raw === 'number') return raw;
  throw new Error(`${what} must be a string or a number`);
};

const locator: Read<ContentLocator> = list(pathKey);

function parseEdit(raw: unknown, what: string): ContentEntryEdit {
  const f = fields(raw, what);
  return { path: locator(f['path'], `${what}.path`), value: f['value'], ...optional(f, 'rename', text) };
}

export function parseContentConfig(raw: unknown): ContentConfigRequest {
  return { force: isFields(raw) && !!raw['force'] };
}

export function parseContentName(raw: unknown): ContentNameRequest {
  const f = fields(raw);
  return { ...projectPath(f), name: text(f['name'], 'name') };
}

export function parseContentWriteEntry(raw: unknown): ContentEntryWrite {
  const f = fields(raw);
  const entry = fields(f['entry'], 'entry');
  const at = entry['locator'];
  return {
    ...projectPath(f),
    entry: { file: text(entry['file'], 'entry.file'), ...(at ? { locator: locator(at, 'entry.locator') } : {}) },
    edits: f['edits'] ? list(parseEdit)(f['edits'], 'edits') : [],
    ...optional(f, 'body', text),
  };
}

export function parseContentValidate(raw: unknown): ContentValidateRequest {
  const f = fields(raw);
  return { ...projectPath(f), collection: text(f['collection'], 'collection'), data: f['data'] };
}

export function parseContentRename(raw: unknown): ContentRenameRequest {
  const f = fields(raw);
  return {
    ...projectPath(f),
    name: text(f['name'], 'name'),
    from: text(f['from'], 'from'),
    to: text(f['to'], 'to'),
  };
}

export function parseContentCreateEntry(raw: unknown): ContentCreateEntryRequest {
  const f = fields(raw);
  return { ...projectPath(f), name: text(f['name'], 'name'), ...filledText(f, 'format') };
}

export function parseContentDeleteEntry(raw: unknown): ContentDeleteEntryRequest {
  const f = fields(raw);
  return { ...projectPath(f), entryFile: text(f['entryFile'], 'entryFile') };
}

export function parseContentSampleEntry(raw: unknown): ContentSampleEntryRequest {
  const f = fields(raw);
  return { ...filledText(f, 'devUrl'), ...filledText(f, 'name'), ...filledText(f, 'id') };
}
