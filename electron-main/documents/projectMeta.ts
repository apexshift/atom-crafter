import fs from 'node:fs';
import path from 'node:path';
import { parseCssLayersMarker, type CssLayersMarker } from '../../shared/cssLayers.ts';
import { removeProjectFile, replaceProjectText } from './projectText.ts';

export const PROJECT_META_REL = path.join('.atomcrafter', 'project.json');

export type ProjectMeta = {
  version: number;
  starter: string;
  designSystem: boolean;
  cssLayers: CssLayersMarker;
};

const EXISTING_PROJECT: Omit<ProjectMeta, 'cssLayers'> = { version: 1, starter: 'existing', designSystem: false };

function metaPath(root: string): string {
  return path.join(root, PROJECT_META_REL);
}

export function readProjectMetaText(root: string): string | null {
  try {
    return fs.readFileSync(metaPath(root), 'utf8');
  } catch {
    return null;
  }
}

export function readProjectMeta(root: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(metaPath(root), 'utf8'));
  } catch {
    return null;
  }
}

export function readCssLayersMarker(root: string): CssLayersMarker | null {
  const meta = readProjectMeta(root);
  return typeof meta === 'object' && meta !== null ? parseCssLayersMarker(Reflect.get(meta, 'cssLayers')) : null;
}

export function writeProjectMeta(dir: string, meta: ProjectMeta): void {
  const file = metaPath(dir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  replaceProjectText(dir, file, `${JSON.stringify(meta, null, 2)}\n`);
}

export function writeCssLayersMarker(root: string, cssLayers: CssLayersMarker): string | null {
  const before = readProjectMetaText(root);
  const meta: unknown = before === null ? EXISTING_PROJECT : JSON.parse(before);
  if (typeof meta !== 'object' || meta === null || Array.isArray(meta)) {
    throw new Error(`${PROJECT_META_REL} is not a JSON object.`);
  }
  const file = metaPath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  replaceProjectText(root, file, `${JSON.stringify({ ...meta, cssLayers }, null, 2)}\n`);
  return before;
}

export function restoreProjectMetaText(root: string, text: string | null): void {
  const file = metaPath(root);
  if (text !== null) replaceProjectText(root, file, text);
  else if (fs.existsSync(file)) removeProjectFile(root, file);
}
