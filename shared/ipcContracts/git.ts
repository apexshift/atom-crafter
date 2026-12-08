export type GitInfo = {
  isRepo: boolean;
  branch?: string;
  branches?: string[];
  remote?: string | null;
  dirty?: boolean;
  dirtyFiles?: string[];
  ahead?: number;
  parked?: string[];
  head?: string | null;
  userEmail?: string | null;
  trunk?: string | null;
  hasUpstream?: boolean;
};

export type GitGhStatus = {
  installed: boolean;
  authed: boolean;
  user?: string | null;
};

export type GitDescribedFile = {
  path: string;
  status?: string | null;
  staged?: boolean;
  kind?: string;
  label?: string;
  from?: string;
};

export type GitProjectPath = { projectPath?: string };

export type GitCheckoutRequest = GitProjectPath & {
  branch: string;
  create?: boolean;
  parkFirst?: boolean;
};

export type GitCheckoutResult = {
  ok?: boolean;
  blocked?: boolean;
  files?: string[];
  error?: string;
  restored?: boolean;
  parked?: boolean;
  parkedFrom?: string | null;
  from?: string;
  [key: string]: unknown;
};

export type GitLogRequest = GitProjectPath & {
  ref?: string;
  limit?: number;
  skip?: number;
  withFiles?: boolean;
};

export type GitLogResult = {
  commits?: Array<Record<string, unknown>>;
  atEnd?: boolean;
};

export type GitCommitRequest = GitProjectPath & {
  message?: string;
  paths?: string[];
};

export type GitMergeRequest = GitProjectPath & { branch: string };

export type GitMergeClash = {
  path: string;
  ours: string | null;
  theirs: string | null;
  parts: unknown;
};

export type GitMergeResult = {
  dirty?: boolean;
  files?: string[] | GitMergeClash[];
  conflicted?: boolean;
  changed?: boolean;
  into?: string | null;
  branch?: string;
  from?: string | null;
  [key: string]: unknown;
};

export type GitMergeChoice = 'ours' | 'theirs' | string[];

export type GitResolveMergeRequest = GitProjectPath & {
  branch: string;
  choices: Record<string, GitMergeChoice>;
};

export type GitDeleteBranchRequest = GitProjectPath & {
  branch: string;
  force?: boolean;
};

export type GitDeleteBranchResult = {
  unmerged?: boolean;
  message?: string;
  [key: string]: unknown;
};

export type GitParkResult = {
  ok?: boolean;
  parked?: unknown;
  branch?: string | null;
  error?: string;
  restored?: boolean;
  [key: string]: unknown;
};

export type GitPublishRequest = GitProjectPath & {
  repoName: string;
  isPrivate: boolean;
};

export type GitPublishResult = {
  ok?: boolean;
  url?: string | null;
  output?: string;
};

export type GitWorktree = {
  path: string;
  head: string | null;
  branch: string | null;
  detached: boolean;
  bare: boolean;
};

export type GitPushRequest = GitProjectPath & { branch: string };

export type GitRefRequest = GitProjectPath & { ref: string };

export type GitRefPathRequest = GitRefRequest & { path: string };

export type GitOk = { ok: true };

export type GitCommitResult = { ok: true; files: number | null };

export type GitRestoreFileResult = GitOk | { ok: false; missing: true; message: string };

export type GitRestoreProjectResult = { ok: true; parked: boolean };

export type GitChannels = {
  'git:info':           { req: string | undefined;      res: GitInfo };
  'git:ghStatus':       { req: string | undefined;      res: GitGhStatus };
  'git:init':           { req: string | undefined;      res: GitOk };
  'git:checkout':       { req: GitCheckoutRequest;      res: GitCheckoutResult };
  'git:log':            { req: GitLogRequest;           res: GitLogResult };
  'git:commitFiles':    { req: GitRefRequest;           res: GitDescribedFile[] };
  'git:allFiles':       { req: GitProjectPath;          res: GitDescribedFile[] };
  'git:status':         { req: GitProjectPath;          res: GitDescribedFile[] };
  'git:fileAt':         { req: GitRefPathRequest;       res: string | null };
  'git:worktrees':      { req: GitProjectPath;          res: GitWorktree[] };
  'git:park':           { req: GitProjectPath;          res: GitParkResult };
  'git:unpark':         { req: GitProjectPath;          res: GitParkResult };
  'git:merge':          { req: GitMergeRequest;         res: GitMergeResult };
  'git:resolveMerge':   { req: GitResolveMergeRequest;  res: GitMergeResult };
  'git:deleteBranch':   { req: GitDeleteBranchRequest;  res: GitDeleteBranchResult };
  'git:commit':         { req: GitCommitRequest;        res: GitCommitResult };
  'git:restoreFile':    { req: GitRefPathRequest;       res: GitRestoreFileResult };
  'git:restoreProject': { req: GitRefRequest;           res: GitRestoreProjectResult };
  'git:push':           { req: GitPushRequest;          res: GitOk };
  'git:publish':        { req: GitPublishRequest;       res: GitPublishResult };
};
