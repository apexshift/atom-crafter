import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseProjectRoot, type ProjectRoot } from '../../shared/domain/paths.ts';
import { confine } from './confine.ts';
import { forgetOwnWrite, mkdirRecorded, noteOwnWrite, recordAsStored, recordBytes } from './ownWrite.ts';
import { digestOf, projectFs } from './projectFs.ts';

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function placed(projectPath: string, absolutePath: string): { root: ProjectRoot; rel: string } {
  const rootPath = path.resolve(projectPath);
  const parsed = parseProjectRoot(rootPath);
  if (!parsed.ok) throw new Error(parsed.error.message);
  const rel = path.relative(rootPath, path.resolve(absolutePath)).split(path.sep).join('/');
  return { root: parsed.value, rel };
}

function currentDigest(absolutePath: string): ReturnType<typeof digestOf> | null {
  try {
    return digestOf(fs.readFileSync(absolutePath));
  } catch (error) {
    if (isEnoent(error)) return null;
    throw error;
  }
}

export function replaceProjectText(projectPath: string, absolutePath: string, text: string): void {
  writeProjectText(projectPath, absolutePath, text, currentDigest(absolutePath));
}

export function writeProjectText(
  projectPath: string,
  absolutePath: string,
  text: string,
  baseDigest: ReturnType<typeof digestOf> | null = null,
): void {
  const { root, rel } = placed(projectPath, absolutePath);
  const written = projectFs.write(root, rel, Buffer.from(text, 'utf8'), { baseDigest });
  if (!written.ok) throw new Error(written.error.message);
}

export function moveProjectFile(projectPath: string, fromAbsolute: string, toAbsolute: string): void {
  const from = placed(projectPath, fromAbsolute);
  const to = placed(projectPath, toAbsolute);
  const moved = projectFs.move(from.root, from.rel, to.rel);
  if (!moved.ok) throw new Error(moved.error.message);
}

export function removeProjectTree(projectPath: string, absolutePath: string): void {
  const { root, rel } = placed(projectPath, absolutePath);
  const removed = projectFs.removeTree(root, rel);
  if (!removed.ok) throw new Error(removed.error.message);
}

export function removeProjectFile(projectPath: string, absolutePath: string): void {
  const { root, rel } = placed(projectPath, absolutePath);
  const removed = projectFs.remove(root, rel);
  if (!removed.ok) throw new Error(removed.error.message);
}

export function writeProjectFiles(projectPath: string, writes: ReadonlyMap<string, string>): void {
  const staged: { target: string; temp: string; bytes: Uint8Array }[] = [];
  const recorded: string[] = [];
  const published: string[] = [];
  try {
    for (const [target, content] of writes) {
      const { root, rel } = placed(projectPath, target);
      if (rel.startsWith('../') || rel === '..' || path.isAbsolute(rel)) {
        throw new Error('Path is outside the project.');
      }
      const rootReal = fs.realpathSync(root);
      const confined = confine(root, rel);
      if (!confined.ok) throw new Error(confined.error.message);
      const confinedAbsolute = path.join(rootReal, ...confined.value.split('/'));
      mkdirRecorded(path.dirname(confinedAbsolute));
      const temp = path.join(
        path.dirname(confinedAbsolute),
        `.${path.basename(confinedAbsolute)}.${crypto.randomUUID()}.tmp`,
      );
      const bytes = Buffer.from(content, 'utf8');
      fs.writeFileSync(temp, bytes);
      staged.push({ target: confinedAbsolute, temp, bytes });
      try {
        fs.chmodSync(temp, fs.statSync(confinedAbsolute).mode);
      } catch (error) {
        if (!isEnoent(error)) throw error;
      }
    }
    for (const { target, temp, bytes } of staged) {
      recordBytes(target, digestOf(bytes));
      recorded.push(target);
      fs.renameSync(temp, target);
      published.push(target);
    }
  } catch (error) {
    for (const abs of recorded) {
      if (published.includes(abs)) continue;
      forgetOwnWrite(abs);
      recordAsStored(abs);
    }
    if (published.length > 0) noteOwnWrite();
    throw error;
  } finally {
    for (const { temp } of staged) {
      try {
        if (fs.existsSync(temp)) fs.unlinkSync(temp);
      } catch {
        continue;
      }
    }
  }
  noteOwnWrite();
}
