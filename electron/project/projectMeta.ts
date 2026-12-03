import fs from 'node:fs';
import path from 'node:path';
import { writeProjectText } from '../fs/projectText.ts';
import { markSelfWrite } from './watch.ts';

export const PROJECT_META_REL = path.join('.atomcrafter', 'project.json');

export type ProjectMeta = {
  version: number;
  starter: string;
  designSystem: boolean;
};

export function readProjectMeta(root: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, PROJECT_META_REL), 'utf8'));
  } catch {
    return null;
  }
}

export function writeProjectMeta(dir: string, meta: ProjectMeta): void {
  const file = path.join(dir, PROJECT_META_REL);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  markSelfWrite(file);
  writeProjectText(dir, file, `${JSON.stringify(meta, null, 2)}\n`);
}
