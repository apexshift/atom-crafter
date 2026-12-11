import fs from 'node:fs';
import path from 'node:path';
import { err, ok, type Result } from '../../shared/result.ts';
import type { HostRoot, ProjectPath, ProjectRoot } from '../../shared/domain/paths.ts';

export type ConfineError = {
  code: 'outside-project';
  message: string;
};

const WALK_LIMIT = 40;

function outside(): ConfineError {
  return { code: 'outside-project', message: 'Path is outside the project.' };
}

function isCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function noFollowFlag(): number | undefined {
  const flag = fs.constants.O_NOFOLLOW;
  return typeof flag === 'number' ? flag : undefined;
}

function isProjectPath(value: string): value is ProjectPath {
  if (value.length === 0 || value.includes('\0') || value.includes('\\') || value.startsWith('/')) return false;
  return value.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function isInside(rootReal: string, target: string): boolean {
  const rel = path.relative(rootReal, target);
  if (rel === '') return true;
  if (path.isAbsolute(rel)) return false;
  return rel !== '..' && !rel.startsWith(`..${path.sep}`);
}

function posixRelative(rootReal: string, targetReal: string): string | null {
  if (!isInside(rootReal, targetReal)) return null;
  const rel = path.relative(rootReal, targetReal);
  if (rel === '') return null;
  return rel.split(path.sep).join('/');
}

type Kind = 'missing' | 'symlink' | 'real' | 'deny';

function classify(target: string): Kind {
  const flag = noFollowFlag();
  const flags = fs.constants.O_RDONLY | (flag ?? 0);
  try {
    const fd = fs.openSync(target, flags);
    fs.closeSync(fd);
  } catch (error) {
    if (isCode(error, 'ENOENT')) return 'missing';
    if (flag !== undefined && isCode(error, 'ELOOP')) return 'symlink';
    return 'deny';
  }
  if (flag === undefined && isLink(target)) return 'symlink';
  return 'real';
}

function isLink(target: string): boolean {
  try {
    return fs.lstatSync(target).isSymbolicLink();
  } catch {
    return false;
  }
}

function rootRealPath(root: ProjectRoot | HostRoot): string {
  try {
    return fs.realpathSync(root);
  } catch (error) {
    throw new Error('Project root does not exist.', { cause: error });
  }
}

function walk(rootReal: string, absolute: string, depth: number): string | null {
  if (depth > WALK_LIMIT) return null;
  if (!isInside(rootReal, absolute)) return null;
  const rel = path.relative(rootReal, absolute);
  if (rel === '') return null;
  const segments = rel.split(path.sep);
  let cursor = rootReal;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (segment === undefined || segment.length === 0 || segment === '.' || segment === '..') return null;
    const next = path.join(cursor, segment);
    const kind = classify(next);
    if (kind === 'deny') return null;
    if (kind === 'missing') {
      if (!isInside(rootReal, cursor)) return null;
      const parentPosix = path.relative(rootReal, cursor).split(path.sep).join('/');
      const rest = segments.slice(index).join('/');
      return parentPosix === '' ? rest : `${parentPosix}/${rest}`;
    }
    if (kind === 'symlink') {
      let real: string;
      try {
        real = fs.realpathSync(next);
      } catch {
        return null;
      }
      if (!isInside(rootReal, real)) return null;
      const rest = segments.slice(index + 1);
      if (rest.length === 0) return posixRelative(rootReal, real);
      return walk(rootReal, path.resolve(real, ...rest), depth + 1);
    }
    let real: string;
    try {
      real = fs.realpathSync(next);
    } catch {
      return null;
    }
    if (!isInside(rootReal, real)) return null;
    cursor = real;
  }
  return posixRelative(rootReal, cursor);
}

function hasDotDotSegment(candidate: string): boolean {
  return candidate.split(/[/\\]/).includes('..');
}

export function confine(root: ProjectRoot | HostRoot, candidate: string): Result<ProjectPath, ConfineError> {
  if (candidate.length === 0 || candidate.includes('\0') || hasDotDotSegment(candidate)) return err(outside());
  const rootReal = rootRealPath(root);
  const absolute = path.resolve(rootReal, candidate);
  const relative = walk(rootReal, absolute, 0);
  if (relative === null || !isProjectPath(relative)) return err(outside());
  return ok(relative);
}
