import path from 'node:path';
import { parseProjectRoot, type ProjectRoot } from '../../shared/domain/paths.ts';
import { projectFs } from './projectFs.ts';

function placed(projectPath: string, absolutePath: string): { root: ProjectRoot; rel: string } {
  const rootPath = path.resolve(projectPath);
  const parsed = parseProjectRoot(rootPath);
  if (!parsed.ok) throw new Error(parsed.error.message);
  const rel = path.relative(rootPath, path.resolve(absolutePath)).split(path.sep).join('/');
  return { root: parsed.value, rel };
}

export function writeProjectText(projectPath: string, absolutePath: string, text: string): void {
  const { root, rel } = placed(projectPath, absolutePath);
  const written = projectFs.write(root, rel, Buffer.from(text, 'utf8'), {});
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
