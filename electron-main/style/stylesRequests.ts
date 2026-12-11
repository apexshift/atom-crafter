import type { StyleWriteRequest } from '../../shared/ipcContracts.ts';
import { requireBaseDigest } from '../documents/writeBase.ts';
import { fields, text } from '../ipcParse.ts';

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
