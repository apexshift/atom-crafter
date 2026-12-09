import type { DevProjectPathRequest, PreviewAtCommitRequest } from '../../shared/ipcContracts.ts';
import { fields, projectPath, text } from '../ipcParse.ts';

export function parseNoPayload(): undefined {
  return undefined;
}

export function parseDevProbe(raw: unknown): string {
  return text(raw, 'url');
}

export function parseDevProjectPath(raw: unknown): DevProjectPathRequest {
  return projectPath(fields(raw));
}

export function parsePreviewAtCommit(raw: unknown): PreviewAtCommitRequest {
  const f = fields(raw);
  return { ref: String(f['ref'] ?? '') };
}
