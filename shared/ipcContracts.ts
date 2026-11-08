// Every IPC channel's payload and result types, in one inventory — shared so
// the bridge contract (bridgeApi.ts) and the renderer's `ipc` client
// (src/ipc.ts) type against the same wire shapes instead of one declaring
// them and the other reaching into it.
//
// Error-code unions and the `Result`/`IpcError` wrapper stay in src/ipc.ts:
// they describe how the renderer wraps a call, not what a channel sends.

import type { FrameworkSettings } from './frameworkSettings';
import type { CmsFieldType } from '../src/schema/cmsSchema.ts';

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
  /** Distinguishes WP collections from native Astro loader collections. */
  sourceType?: 'wordpress';
  /** Links back to the sources.json entry id. */
  sourceId?: string;
  /** WP REST API base path, e.g. "posts". Only present when sourceType is "wordpress". */
  restBase?: string;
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

export type ContentCreateEntryRequest = ContentProjectPath & {
  name: string;
  format?: string;
};

export type ContentCreateEntryResult = {
  file: string;
  id: string;
};

export type ContentDeleteEntryRequest = ContentProjectPath & {
  entryFile: string;
};

export type ContentDeleteEntryResult = {
  file: string;
};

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

/** Domain result from css:* mutation handlers — promoted from electron/cssVars.ts (#688 D6b). */
export type CssMutationOk = {
  ok: true;
  /** The file no longer says what the panel was showing; offsets are void. */
  stale?: boolean;
  changed?: boolean;
  name?: string;
  title?: string;
  files?: number;
  occurrences?: number;
  error?: undefined;
};
export type CssMutationFail = {
  ok: false;
  stale?: boolean;
  error: string;
  changed?: undefined;
  name?: undefined;
  title?: undefined;
  files?: undefined;
  occurrences?: undefined;
};
export type CssMutationResult = CssMutationOk | CssMutationFail;
/** css:variables takes the project path for symmetry; the handler reads requireRoot(). */
export type CssVariablesRequest = string | undefined;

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

// Assets text read/write
// projectPath is accepted but unused by handlers (requireRoot pattern)
export type AssetsReadTextRequest = { projectPath?: string | undefined; rel: string };
export type AssetsReadTextResult = { text: string };
export type AssetsWriteTextRequest = { projectPath?: string | undefined; rel: string; text: string };

// Page and folder mutations
// projectPath is accepted but ignored by handlers — they use requireRoot().
export type PageOkResult = { ok: true };
export type PageWriteRequest = { pagePath: string; model: unknown };
export type PageWriteRawRequest = { pagePath: string; source: string };
export type PageDeleteRequest = string;
export type PageCreateRequest = {
  projectPath?: string;
  name: string;
  /** Absolute path of the layout file; the handler imports it relative to the new page. */
  layout?: { name: string; path: string } | null;
};
export type PageCreateResult = { pagePath: string };
export type PageMoveRequest = { projectPath?: string; from: string; to: string };
export type PageMoveResult = { newPath: string };
export type PageFolderDirRequest = { projectPath?: string; dir: string };
export type PageFolderRenameRequest = { projectPath?: string; from: string; to: string };
export type PageDynamicPathsRequest = { projectPath?: string; pagePath: string; devUrl?: string };
export type PageDynamicPathsEntry = {
  params: Record<string, unknown>;
  props: unknown;
  route: string;
  label: string;
};
export type PageDynamicPathsResult = { entries: PageDynamicPathsEntry[]; error?: string | null };
export type PageImportPathForRequest = { projectPath?: string | undefined; pagePath: string; targetPath: string };
export type PageImportPathForResult = { relative: string; srcRelative: string | null };
export type PageRebaseImportRequest = { fromPagePath: string; toPagePath: string; spec?: string | undefined };
export type PageRebaseImportResult = { path: string };

/**
 * Channel name → wire shapes for invoke channels that are typed end to end
 * (#688 D6a). Main's handler (`electron/ipcHandle.ts`), preload's relay and
 * the `AvbBridge` method all key off this map, so a handler cannot accept a
 * looser bag than the bridge sends, and preload cannot wire a method to the
 * wrong channel. Channels join it a group at a time; the rest still go
 * through the untyped relay.
 */
export type IpcChannels = {
  'page:read':         { req: PageReadRequest;         res: PageReadResult };
  'page:write':        { req: PageWriteRequest;        res: PageOkResult };
  'page:writeRaw':     { req: PageWriteRawRequest;     res: PageOkResult };
  'page:create':       { req: PageCreateRequest;       res: PageCreateResult };
  'page:delete':       { req: PageDeleteRequest;       res: PageOkResult };
  'page:move':         { req: PageMoveRequest;         res: PageMoveResult };
  'pagefolder:create': { req: PageFolderDirRequest;    res: PageOkResult };
  'pagefolder:rename': { req: PageFolderRenameRequest; res: PageOkResult };
  'pagefolder:delete': { req: PageFolderDirRequest;    res: PageOkResult };

  'css:variables':       { req: CssVariablesRequest;       res: CssVariablesResult };
  'css:setVariable':     { req: CssSetVariableEdit;        res: CssMutationResult };
  'css:moveVariables':   { req: CssMoveVariablesRequest;   res: CssMutationResult };
  'css:addVariables':    { req: CssAddVariablesRequest;    res: CssMutationResult };
  'css:renameVariables': { req: CssRenameVariablesRequest; res: CssMutationResult };
  'css:setSectionTitle': { req: CssSectionTitleEdit;       res: CssMutationResult };
  'css:removeSection':   { req: CssRemoveSectionEdit;      res: CssMutationResult };
  'css:addSection':      { req: CssAddSectionEdit;         res: CssMutationResult };
  'css:moveHeading':     { req: CssMoveHeadingEdit;        res: CssMutationResult };
};

export type IpcChannel = keyof IpcChannels;
export type IpcRequest<C extends IpcChannel> = IpcChannels[C]['req'];
export type IpcResponse<C extends IpcChannel> = IpcChannels[C]['res'];
/** The bridge method shape for a typed channel: one payload in, the result out. */
export type Invoke<C extends IpcChannel> = (payload: IpcRequest<C>) => Promise<IpcResponse<C>>;

/** Push event from the watcher: `{ external }` for out-of-app edits, `{ styles, path }` for style reloads. */
export type PageMaybeChangedData = { external?: boolean; styles?: boolean; path?: string };

// Component create / usage
export type ComponentCreateRequest = {
  projectPath?: string | undefined;
  pagePath?: string | undefined;
  name: string;
  nodes?: unknown[];
  imports?: unknown[];
  props?: string[];
  blank?: boolean;
};
/** `text` is exactly what was written — convert's undo compares against it (#724). */
export type ComponentCreateResult = { path: string; rel: string; name: string; text: string };
export type ComponentUsageKind = 'page' | 'layout' | 'component' | 'file';
export type ComponentUsageFile = { rel: string; path: string; kind: ComponentUsageKind; count: number };
export type ComponentUsageRequest = { projectPath?: string | undefined; name: string; exclude?: string | null | undefined };
export type ComponentUsageResult = { files: ComponentUsageFile[]; total: number };

// CSS edit envelopes — the only declaration; electron/cssVars.ts imports these (#688 D6b).
// #514: deferred `template.serializeNodes` node narrowing until AstroNode is in shared/.
export type CssSetVariableEdit = {
  file: string;
  valueStart: number;
  valueEnd: number;
  expect?: string;
  value: string;
};
export type CssAddVariableEdit = {
  file: string;
  selector: string;
  name: string;
  value?: string;
  after?: string;
};
export type CssMoveVariableEdit = {
  file: string;
  selector: string;
  name: string;
  target?: string | null;
  at?: number;
};
export type CssMoveSectionEdit = {
  file: string;
  selector: string;
  names: string[];
  target?: string | null;
};
export type CssSectionTitleEdit = {
  file: string;
  start: number;
  end: number;
  expect?: string;
  title?: string;
};
export type CssRemoveSectionEdit = {
  file: string;
  start: number;
  end: number;
  expect?: string;
};
export type CssMoveHeadingEdit = {
  file: string;
  selector: string;
  start: number;
  end: number;
  expect?: string;
  before?: string | null;
};
export type CssAddSectionEdit = {
  file: string;
  selector: string;
  title?: string;
  before?: string;
  at?: number;
};
export type CssRenameVariablesPair = { from: string; to: string };
export type CssMoveVariablesRequest = CssProjectPath & { moves: Array<CssMoveVariableEdit | CssMoveSectionEdit> };
export type CssAddVariablesRequest = CssProjectPath & { adds: CssAddVariableEdit[] };
export type CssRenameVariablesRequest = CssProjectPath & { renames?: CssRenameVariablesPair[] | null };

// WordPress connector
export type WpContentTypeRef = { restBase: string; label: string };

export type WpFieldNamespace = 'core' | 'acf';

export type WpFieldMapping = {
  key: string;
  namespace: WpFieldNamespace;
  type: Exclude<CmsFieldType, 'code'>;
  label: string;
  included: boolean;
};

export type WpCollectionSchema = {
  mappings: WpFieldMapping[];
  inferredAt: string; // ISO 8601 timestamp
};

export type PageNode = {
  id: number;
  slug: string;
  title: string;
  link: string;
  parent: number;
  children: PageNode[];
};

export type WpTestRequest = { url: string };
export type WpTestResult =
  | { ok: true; contentTypes: WpContentTypeRef[] }
  | { ok: false; kind: 'invalid-url' | 'host-unreachable' | 'not-wordpress' | 'no-public-types' };

export type WpSaveRequest = {
  id?: string | null;
  url: string;
  label?: string;
  contentTypes: WpContentTypeRef[];
};

export type WpOkResult = { ok: true };

export type WpIdRequest = { id: string };

export type WpSyncResult =
  | { ok: true; contentTypes: WpContentTypeRef[] }
  | { ok: false; kind: 'invalid-url' | 'host-unreachable' | 'not-wordpress' | 'no-public-types' };

export type WpCollectionGroup = {
  name: string;
  restBase: string;
  items: Record<string, unknown>[];
};

export type WpEntriesRequest = { sourceId: string; restBase: string };

export type WpCollectionsResult = { entries: Record<string, unknown>[]; total: number };

export type WpSourceEntry = {
  id: string;
  type: 'wordpress';
  url: string;
  label?: string;
  enabled?: boolean;
  contentTypes: WpContentTypeRef[];
  pages?: PageNode[];
  schemas?: Record<string, WpCollectionSchema>;
};

export type WpSourcesResult = {
  version: 1;
  sources: WpSourceEntry[];
};

export type WpScaffoldProjectRequest = {
  name: string;
  parentPath: string;
  url: string;
  contentTypes: WpContentTypeRef[];
};

export type WpScaffoldProjectResult = {
  ok: true;
  projectPath: string;
};

export type WpInferSchemaRequest = { sourceId: string; restBase: string };

export type WpInferSchemaResult =
  | { ok: true; schema: WpCollectionSchema }
  | { ok: false; kind: 'invalid-url' | 'host-unreachable' | 'not-wordpress' | 'no-public-types' | 'no-entries' };

export type WpSaveSchemaRequest = { sourceId: string; restBase: string; schema: WpCollectionSchema };
