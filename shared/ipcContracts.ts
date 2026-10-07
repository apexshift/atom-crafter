// Every IPC channel's payload and result types, in one inventory — shared so
// the bridge contract (bridgeApi.ts) and the renderer's `ipc` client
// (src/ipc.ts) type against the same wire shapes instead of one declaring
// them and the other reaching into it.
//
// Error-code unions and the `Result`/`IpcError` wrapper stay in src/ipc.ts:
// they describe how the renderer wraps a call, not what a channel sends.

import type { FrameworkSettings } from './frameworkSettings';

export type ProjectDialogResult = {
  canceled?: boolean;
  error?: string;
  projectPath?: string;
  [key: string]: unknown;
};

export type ProjectCreateStarterRequest = {
  starter?: string;
  parentPath: string;
  name: string;
};

export type ProjectCreateStarterResult = { projectPath: string };

export type RecentsRefreshResult = {
  thumb?: string;
  stale?: boolean;
  [key: string]: unknown;
};

export type SrcResolveRequest = {
  projectPath: string;
  fromFile: string;
  spec: string;
};

export type SrcResolveResult = {
  ok?: boolean;
  rel?: string | null;
  [key: string]: unknown;
};

export type AssetsDimensionsRequest = {
  projectPath: string;
  rel: string;
};

export type AssetsDimensionsResult = {
  dims?: { w?: number; h?: number; width?: number; height?: number };
  [key: string]: unknown;
};

export type AssetEntry = {
  rel: string;
  name: string;
  parent: string;
  isDir: boolean;
  root?: string;
  isRoot?: boolean;
  size?: number;
  abs?: string;
};

export type AssetsListResult = {
  entries: AssetEntry[];
  missing: boolean;
};

export type AssetsProjectPath = { projectPath: string };

export type AssetsDestRequest = AssetsProjectPath & { destRel: string };

export type AssetsUploadRequest = AssetsDestRequest & { filePaths: string[] };

export type AssetsMoveRequest = AssetsProjectPath & { fromRel: string; toDirRel: string };

export type AssetsRenameRequest = AssetsProjectPath & { rel: string; newName: string };

export type AssetsRelRequest = AssetsProjectPath & { rel: string };

export type AssetsMkdirRequest = AssetsProjectPath & { parentRel: string; name: string };

/** move / rename / delete / mkdir */
export type AssetsMutationResult = { ok: boolean };

/** upload / pickUpload — host returns a count, not `{ ok }`. */
export type AssetsUploadResult = { added: number };

/** Chip / History panel view of `git:info`. Soft fields omitted when `isRepo` is false. */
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

export type GitProjectPath = { projectPath: string };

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
  message: string;
  paths?: string[];
};

export type GitMergeRequest = GitProjectPath & { branch: string };

export type GitMergeResult = {
  dirty?: boolean;
  files?: string[];
  conflicted?: boolean;
  changed?: boolean;
  into?: string;
  branch?: string;
  from?: string;
  [key: string]: unknown;
};

export type GitResolveMergeRequest = GitProjectPath & {
  branch: string;
  choices: Record<string, 'ours' | 'theirs'>;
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
  branch?: string;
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

export type GitPushRequest = GitProjectPath & { branch: string };

export type CmsFile = {
  rel: string;
  name?: string;
  dir?: string;
  [key: string]: unknown;
};

export type CmsListResult = { files: CmsFile[] };

export type CmsProjectPath = { projectPath: string };

/** Same wire shape as CMS; named separately so content APIs don’t read as CMS-owned. */
export type ContentProjectPath = { projectPath: string };

export type CmsRelRequest = CmsProjectPath & { rel: string };

export type CmsOkResult = { ok: true };

export type CmsReadResult = { data: unknown };

export type CmsWriteRequest = CmsRelRequest & { data: unknown };

export type CmsCreateRequest = CmsProjectPath & { name: string };

export type CmsCreateResult = { rel: string };

export type CmsMetaResult = { meta: Record<string, unknown> };

export type CmsSetMetaRequest = CmsRelRequest & { fields: unknown };

export type CmsUsageResult = { files: string[] };

export type CmsSetMetaResult = { ok: true };

export type ContentCollectionSummary = {
  name: string;
  editable?: boolean;
  loader?: unknown;
  hasSchema?: boolean;
  freeform?: boolean;
  error?: string | null;
  count?: number;
  [key: string]: unknown;
};

export type ContentCollectionsResult = {
  collections: ContentCollectionSummary[];
  covered?: unknown;
  configPath?: string;
  missing?: boolean;
  error?: string;
  [key: string]: unknown;
};

export type ContentNameRequest = ContentProjectPath & { name: string };

export type ContentEntriesResult = {
  collection?: Record<string, unknown>;
  entries?: Array<Record<string, unknown>>;
  parsed?: boolean;
  parserNote?: string;
  [key: string]: unknown;
};

export type ContentWriteEntryRequest = ContentProjectPath & {
  entry: { file: string; locator?: unknown };
  edits: unknown[];
  body?: unknown;
};

export type ContentWriteEntryResult = { ok: true; changed?: boolean };

export type ContentRenameResult = { files?: string[]; [key: string]: unknown };

export type ContentValidateRequest = ContentProjectPath & {
  collection: string;
  data: unknown;
};

export type ContentValidateResult = { issues?: unknown[] };

export type ContentTargetsResult = { targets: Array<{ id: string; title?: string }> };

export type ContentRenameRequest = ContentNameRequest & { from: string; to: string };

export type ContentRenamePlanResult = {
  move?: Record<string, unknown>;
  pointers?: unknown[];
  imageEdits?: unknown[];
  entry?: { id: string; file: string };
  [key: string]: unknown;
};

export type CssProjectPath = { projectPath: string };

export type CssVariablesResult = {
  files?: unknown[];
  values?: Record<string, unknown>;
  error?: string | null;
  [key: string]: unknown;
};

/** Domain result from css:* mutation handlers (`{ ok: true }` / `{ ok: false, error }`). */
export type CssMutationResult = {
  ok: boolean;
  error?: string;
  [key: string]: unknown;
};

export type StyleFileInfo = {
  path: string;
  rel?: string;
  name?: string;
  size?: number;
  [key: string]: unknown;
};

export type StyleFilesResult = { files: StyleFileInfo[] };

export type StyleReadResult = { css: string };

export type StyleWriteRequest = { filePath: string; css: string };

export type MenuChannel = 'sound' | 'openProject' | 'closeProject' | 'undo' | 'redo' | 'copy' | 'paste' | 'copySelection' | 'insert' | 'showShortcuts' | 'showTours';

export type PageReadRequest = string;

export type PageReadResult = {
  editable: boolean;
  model?: unknown;
  source?: string;
  reason?: string;
  [key: string]: unknown;
};

/** Discriminated callback type for `menu.on`: `sound` sends a boolean, all other channels send nothing. */
export type MenuOnCallback<C extends MenuChannel> = C extends 'sound'
  ? (on: boolean) => void
  : () => void;

export type FrameworkWriteRequest = {
  settings: FrameworkSettings;
  css: string;
};

export type FrameworkWriteResult = {
  ok: true;
  needsManualImport?: boolean;
};

/** Mirrors the `Breakpoint` interface in shared/breakpoints.ts. */
export type Breakpoint = {
  id: string;
  label: string;
  maxWidth: number | null;
  base?: boolean;
  /** Id into the icon catalog (#186) — see src/icons/breakpointIconCatalog.ts. */
  icon?: string;
  /** Compile-time toggle (#214): skip this tier's `@media` on regenerate. */
  paused?: boolean;
};

export type BreakpointModelFile = {
  rel: string;
  name: string;
  path: string;
  kind: 'css' | 'astro';
};

export type BreakpointsWriteRequest = {
  breakpoints: Breakpoint[];
};
