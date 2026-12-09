import type {
  GitCheckoutRequest,
  GitCommitRequest,
  GitDeleteBranchRequest,
  GitLogRequest,
  GitMergeChoice,
  GitMergeRequest,
  GitProjectPath,
  GitPublishRequest,
  GitPushRequest,
  GitRefPathRequest,
  GitRefRequest,
  GitResolveMergeRequest,
} from '../../shared/ipcContracts.ts';
import { bool, fields, finite, list, optional, projectPath, text, type Fields, type Read } from '../ipcParse.ts';

function present<K extends string, T>(f: Fields, key: K, read: Read<T>): { [P in K]?: T } {
  return f[key] == null ? {} : optional(f, key, read);
}

function mergeChoice(raw: unknown, what: string): GitMergeChoice {
  if (Array.isArray(raw)) return list(text)(raw, what);
  return raw === 'theirs' ? 'theirs' : 'ours';
}

function mergeChoices(raw: unknown, what: string): Record<string, GitMergeChoice> {
  const f = fields(raw, what);
  return Object.fromEntries(Object.keys(f).map((file) => [file, mergeChoice(f[file], `${what}.${file}`)]));
}

export function parseGitProjectPath(raw: unknown): GitProjectPath {
  return projectPath(fields(raw));
}

export function parseGitRef(raw: unknown): GitRefRequest {
  const f = fields(raw);
  return { ...projectPath(f), ref: text(f['ref'], 'ref') };
}

export function parseGitRefPath(raw: unknown): GitRefPathRequest {
  const f = fields(raw);
  return { ...projectPath(f), ref: text(f['ref'], 'ref'), path: text(f['path'], 'path') };
}

export function parseGitBranch(raw: unknown): GitMergeRequest & GitPushRequest {
  const f = fields(raw);
  return { ...projectPath(f), branch: text(f['branch'], 'branch') };
}

export function parseGitCheckout(raw: unknown): GitCheckoutRequest {
  const f = fields(raw);
  return {
    ...projectPath(f),
    branch: text(f['branch'], 'branch'),
    create: Boolean(f['create']),
    parkFirst: Boolean(f['parkFirst']),
  };
}

export function parseGitLog(raw: unknown): GitLogRequest {
  const f = fields(raw);
  return {
    ...projectPath(f),
    ...present(f, 'ref', text),
    ...optional(f, 'limit', finite),
    ...optional(f, 'skip', finite),
    ...optional(f, 'withFiles', bool),
  };
}

export function parseGitResolveMerge(raw: unknown): GitResolveMergeRequest {
  const f = fields(raw);
  return { ...projectPath(f), branch: text(f['branch'], 'branch'), choices: mergeChoices(f['choices'], 'choices') };
}

export function parseGitDeleteBranch(raw: unknown): GitDeleteBranchRequest {
  const f = fields(raw);
  return { ...projectPath(f), branch: text(f['branch'], 'branch'), force: Boolean(f['force']) };
}

export function parseGitCommit(raw: unknown): GitCommitRequest {
  const f = fields(raw);
  return { ...projectPath(f), ...present(f, 'message', text), ...present(f, 'paths', list(text)) };
}

export function parseGitPublish(raw: unknown): GitPublishRequest {
  const f = fields(raw);
  return { ...projectPath(f), repoName: text(f['repoName'], 'repoName'), isPrivate: Boolean(f['isPrivate']) };
}
