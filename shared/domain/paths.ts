import { err, ok, type Result } from '../result.ts';

declare const projectRootBrand: unique symbol;
declare const hostRootBrand: unique symbol;
declare const projectPathBrand: unique symbol;
declare const digestBrand: unique symbol;

export type ProjectRoot = string & { readonly [projectRootBrand]: true };
export type HostRoot = string & { readonly [hostRootBrand]: true };
export type ProjectPath = string & { readonly [projectPathBrand]: true };
export type Digest = string & { readonly [digestBrand]: true };

const DIGEST_PATTERN = /^[0-9a-f]{64}$/;

export type DigestError = {
  code: 'digest-invalid';
  message: string;
};

export function isDigest(value: string): value is Digest {
  return DIGEST_PATTERN.test(value);
}

export function parseDigest(value: string): Result<Digest, DigestError> {
  if (isDigest(value)) return ok(value);
  return err({ code: 'digest-invalid', message: 'Digest must be 64 lowercase hex characters.' });
}

export type ProjectRootError = {
  code: 'project-root-invalid';
  message: string;
};

function isAbsolutePath(value: string): boolean {
  if (value.startsWith('/')) return true;
  if (value.startsWith('\\\\')) return true;
  return /^[A-Za-z]:[\\/]/.test(value);
}

export function isProjectRoot(value: string): value is ProjectRoot {
  if (value.length === 0 || value.includes('\0')) return false;
  if (!isAbsolutePath(value)) return false;
  if (value.length > 1 && (value.endsWith('/') || value.endsWith('\\'))) return false;
  return !value.split(/[/\\]/).includes('..');
}

export function parseProjectRoot(value: string): Result<ProjectRoot, ProjectRootError> {
  if (isProjectRoot(value)) return ok(value);
  return err({
    code: 'project-root-invalid',
    message: 'Project root must be an absolute path with no .. segment and no trailing separator.',
  });
}

export function isHostRoot(value: string): value is HostRoot {
  return isProjectRoot(value);
}
