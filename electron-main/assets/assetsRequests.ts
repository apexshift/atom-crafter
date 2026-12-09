import type {
  AssetsDestRequest,
  AssetsMkdirRequest,
  AssetsMoveRequest,
  AssetsRelRequest,
  AssetsRenameRequest,
  AssetsUploadRequest,
  AssetsWriteTextRequest,
} from '../../shared/ipcContracts.ts';
import { fields, list, projectPath, text, type Fields } from '../ipcParse.ts';

function rel(raw: unknown): string {
  return String(raw || '');
}

function filePaths(f: Fields): string[] {
  const raw = f['filePaths'];
  return raw ? list(text)(raw, 'filePaths') : [];
}

export function parseAssetsDest(raw: unknown): AssetsDestRequest {
  const f = fields(raw);
  return { ...projectPath(f), destRel: rel(f['destRel']) };
}

export function parseAssetsUpload(raw: unknown): AssetsUploadRequest {
  const f = fields(raw);
  return { ...projectPath(f), destRel: rel(f['destRel']), filePaths: filePaths(f) };
}

export function parseAssetsMove(raw: unknown): AssetsMoveRequest {
  const f = fields(raw);
  return { ...projectPath(f), fromRel: rel(f['fromRel']), toDirRel: rel(f['toDirRel']) };
}

export function parseAssetsRename(raw: unknown): AssetsRenameRequest {
  const f = fields(raw);
  return { ...projectPath(f), rel: rel(f['rel']), newName: String(f['newName']) };
}

export function parseAssetsRel(raw: unknown): AssetsRelRequest {
  const f = fields(raw);
  return { ...projectPath(f), rel: rel(f['rel']) };
}

export function parseAssetsWriteText(raw: unknown): AssetsWriteTextRequest {
  const f = fields(raw);
  return { ...projectPath(f), rel: rel(f['rel']), text: text(f['text'], 'text') };
}

export function parseAssetsMkdir(raw: unknown): AssetsMkdirRequest {
  const f = fields(raw);
  return { ...projectPath(f), parentRel: rel(f['parentRel']), name: String(f['name']) };
}
