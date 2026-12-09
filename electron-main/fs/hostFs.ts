import fs from 'node:fs';
import path from 'node:path';
import { isHostRoot, type HostRoot } from '../../shared/domain/paths.ts';
import { atomicWrite } from './atomicWrite.ts';
import { confine } from './confine.ts';
import { projectFs } from './projectFs.ts';

function placed(rootDir: string, absolutePath: string): { root: HostRoot; rel: string } {
  const rootPath = path.resolve(rootDir);
  if (!isHostRoot(rootPath)) {
    throw new Error('Host root must be an absolute path with no .. segment and no trailing separator.');
  }
  const rel = path.relative(rootPath, path.resolve(absolutePath)).split(path.sep).join('/');
  return { root: rootPath, rel };
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  return 'The write failed.';
}

export function writeHostBytes(rootDir: string, absolutePath: string, bytes: Uint8Array): void {
  const { root, rel } = placed(rootDir, absolutePath);
  const confined = confine(root, rel);
  if (!confined.ok) throw new Error('Path is outside the host directory.');
  let rootReal: string;
  try {
    rootReal = fs.realpathSync(root);
  } catch (error) {
    throw new Error(messageOf(error));
  }
  const absolute = path.join(rootReal, ...confined.value.split('/'));
  try {
    atomicWrite(absolute, bytes);
  } catch (error) {
    throw new Error(messageOf(error));
  }
}

export function removeHostFile(rootDir: string, absolutePath: string): void {
  const { root, rel } = placed(rootDir, absolutePath);
  const removed = projectFs.remove(root, rel, false);
  if (!removed.ok) {
    if (removed.error.code === 'outside-project') throw new Error('Path is outside the host directory.');
    throw new Error(removed.error.message);
  }
}
