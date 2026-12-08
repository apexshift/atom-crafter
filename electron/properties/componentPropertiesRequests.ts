import { parsePropertyChange } from '../../shared/componentProperties.ts';
import type {
  ComponentPropertiesEditRequest,
  ComponentPropertiesReadRequest,
  ComponentPropertyRename,
  ComponentPropertyRenameRequest,
} from '../../shared/ipcContracts.ts';
import { fields, text, type Fields } from '../ipcParse.ts';

function fallbackProjectPath(f: Fields): { projectPath?: string } {
  const value = f['projectPath'];
  return typeof value === 'string' && value ? { projectPath: value } : {};
}

function propertyRename(raw: unknown): ComponentPropertyRename {
  const f = fields(raw, 'rename');
  return { from: text(f['from'], 'rename.from'), to: text(f['to'], 'rename.to') };
}

export function parseComponentPropertiesRead(raw: unknown): ComponentPropertiesReadRequest {
  const f = fields(raw);
  return { ...fallbackProjectPath(f), file: text(f['file'], 'file') };
}

export function parseComponentPropertiesEdit(raw: unknown): ComponentPropertiesEditRequest {
  const f = fields(raw);
  return {
    ...parseComponentPropertiesRead(f),
    source: text(f['source'], 'source'),
    change: parsePropertyChange(f['change']),
  };
}

export function parseComponentPropertyRename(raw: unknown): ComponentPropertyRenameRequest {
  const f = fields(raw);
  return {
    ...parseComponentPropertiesRead(f),
    source: text(f['source'], 'source'),
    rename: propertyRename(f['rename']),
  };
}
