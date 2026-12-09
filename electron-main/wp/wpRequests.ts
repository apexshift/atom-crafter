import type {
  WpEntriesRequest,
  WpIdRequest,
  WpSaveRequest,
  WpSaveSchemaRequest,
  WpScaffoldProjectRequest,
  WpTestRequest,
} from '../../shared/ipcContracts.ts';
import { fields, text } from '../ipcParse.ts';
import { decodeCollectionSchema, decodeContentTypes } from './sourcesJson.ts';

function nonEmptyText(raw: unknown, what: string): string {
  const value = text(raw, what);
  if (!value) throw new Error(`${what} must be a non-empty string`);
  return value;
}

export function parseNoPayload(): undefined {
  return undefined;
}

export function parseWpTest(raw: unknown): WpTestRequest {
  return { url: text(fields(raw)['url'], 'url') };
}

export function parseWpSave(raw: unknown): WpSaveRequest {
  const f = fields(raw);
  const { id, label } = f;
  return {
    id: typeof id === 'string' && id ? id : null,
    url: text(f['url'], 'url'),
    ...(typeof label === 'string' ? { label } : {}),
    contentTypes: decodeContentTypes(f['contentTypes']),
  };
}

export function parseWpId(raw: unknown): WpIdRequest {
  return { id: text(fields(raw)['id'], 'id') };
}

export function parseWpEntries(raw: unknown): WpEntriesRequest {
  const f = fields(raw);
  return { sourceId: nonEmptyText(f['sourceId'], 'sourceId'), restBase: nonEmptyText(f['restBase'], 'restBase') };
}

export function parseWpSaveSchema(raw: unknown): WpSaveSchemaRequest {
  const f = fields(raw);
  const schema = decodeCollectionSchema(f['schema']);
  if (!schema) throw new Error('schema must be an object with a string inferredAt');
  return { ...parseWpEntries(f), schema };
}

export function parseWpScaffoldProject(raw: unknown): WpScaffoldProjectRequest {
  const f = fields(raw);
  return {
    name: text(f['name'], 'name'),
    parentPath: text(f['parentPath'], 'parentPath'),
    url: text(f['url'], 'url'),
    contentTypes: decodeContentTypes(f['contentTypes']),
  };
}
