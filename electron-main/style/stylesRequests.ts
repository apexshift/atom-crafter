import type { CssClassRenameRequest, CssRenameClassRequest, StyleWriteRequest } from '../../shared/ipcContracts.ts';
import { requireBaseDigest } from '../documents/writeBase.ts';
import { fields, list, optional, text } from '../ipcParse.ts';

export function parseStyleReadFile(raw: unknown): string {
  return text(raw, 'filePath');
}

export function parseStyleWriteFile(raw: unknown): StyleWriteRequest {
  const f = fields(raw);
  return {
    filePath: text(f['filePath'], 'filePath'),
    css: text(f['css'], 'css'),
    baseDigest: requireBaseDigest(f),
  };
}

export function parseCssClassRename(raw: unknown): CssClassRenameRequest {
  const f = fields(raw);
  return { from: text(f['from'], 'from'), to: text(f['to'], 'to') };
}

export function parseCssRenameClass(raw: unknown): CssRenameClassRequest {
  const f = fields(raw);
  return { ...parseCssClassRename(raw), ...optional(f, 'skip', list(text)) };
}
