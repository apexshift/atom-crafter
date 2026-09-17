export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export type PageErrorCode = 'page/unknown';

export type ProjectErrorCode = 'project/unknown';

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


export type AssetsErrorCode = 'assets/unknown';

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

export type SrcErrorCode = 'src/unknown';

export type StyleErrorCode = 'style/unknown';

export type GitErrorCode = 'git/unknown';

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

export type PreviewErrorCode = 'preview/unknown';

export type CmsErrorCode = 'cms/unknown';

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

export type ContentErrorCode = 'content/unknown';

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

export type CssErrorCode = 'css/unknown';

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

export type DevErrorCode = 'dev/unknown';

export type TerminalErrorCode = 'terminal/unknown';

export type RecentsErrorCode = 'recents/unknown';

export type ShellErrorCode = 'shell/unknown';

export type NativeErrorCode = 'native/unknown';

export type SettingsErrorCode = 'settings/unknown';

export type SelectionErrorCode = 'selection/unknown';

export type MenuChannel = 'sound' | 'openProject' | 'closeProject' | 'undo' | 'redo' | 'copy' | 'paste' | 'copySelection' | 'insert' | 'showShortcuts';

export type FrameworkErrorCode = 'framework/unknown';

export type FrameworkWriteRequest = {
  settings: import('./framework-engine').FrameworkSettings;
  css: string;
};

export type FrameworkWriteResult = {
  ok: true;
  needsManualImport?: boolean;
};

export type BreakpointsErrorCode = 'breakpoints/unknown';

/** Mirrors the `Breakpoint` JSDoc typedef in shared/breakpoints.mjs. */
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

export type IpcErrorCode = 'ipc/unknown' | PageErrorCode | ProjectErrorCode | AssetsErrorCode | SrcErrorCode | StyleErrorCode | GitErrorCode | PreviewErrorCode | CmsErrorCode | ContentErrorCode | CssErrorCode | DevErrorCode | TerminalErrorCode | RecentsErrorCode | ShellErrorCode | NativeErrorCode | SettingsErrorCode | SelectionErrorCode | FrameworkErrorCode | BreakpointsErrorCode;

export type IpcError = { code: IpcErrorCode; message: string };

async function invoke<T>(fn: () => Promise<T>, code: IpcErrorCode = 'ipc/unknown'): Promise<Result<T, IpcError>> {
  try {
    return { ok: true, value: await fn() };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: { code, message } };
  }
}

export interface AvbBridge {
  platform: string;

  // Project
  openProjectDialog: (payload?: unknown) => Promise<ProjectDialogResult>;
  newProjectDialog: (payload?: unknown) => Promise<ProjectDialogResult>;
  scaffoldProject: (payload?: unknown) => Promise<any>;
  createAstroProject: (payload?: unknown) => Promise<unknown>;
  parentDialog: (payload?: unknown) => Promise<ProjectDialogResult>;
  createStarter: (payload: ProjectCreateStarterRequest) => Promise<ProjectCreateStarterResult>;
  hasNodeModules: (payload?: unknown) => Promise<any>;
  installDeps: (payload?: unknown) => Promise<any>;
  scanProject: (payload?: unknown) => Promise<any>;
  listProjectClasses: (payload?: unknown) => Promise<any>;
  watchProject: (payload?: unknown) => Promise<any>;

  // Assets (public/)
  listAssets: (projectPath?: string) => Promise<AssetsListResult>;
  pickUploadAssets: (payload: AssetsDestRequest) => Promise<AssetsUploadResult>;
  uploadAssets: (payload: AssetsUploadRequest) => Promise<AssetsUploadResult>;
  moveAsset: (payload: AssetsMoveRequest) => Promise<AssetsMutationResult>;
  renameAsset: (payload: AssetsRenameRequest) => Promise<AssetsMutationResult>;
  deleteAsset: (payload: AssetsRelRequest) => Promise<AssetsMutationResult>;
  mkdirAssets: (payload: AssetsMkdirRequest) => Promise<AssetsMutationResult>;
  readAssetText: (payload?: unknown) => Promise<any>;
  writeAssetText: (payload?: unknown) => Promise<any>;
  readSymbolSource: (payload?: unknown) => Promise<any>;
  resolveSourcePath: (payload: SrcResolveRequest) => Promise<SrcResolveResult>;
  assetDimensions: (payload: AssetsDimensionsRequest) => Promise<AssetsDimensionsResult>;
  readSourceText: (payload?: unknown) => Promise<any>;
  writeSourceText: (payload?: unknown) => Promise<any>;
  getFilePath: (file: File) => string | null;
  onAssetsChanged: (cb: () => void) => () => void;

  copySelection: (payload?: unknown) => Promise<any>;

  // CMS (JSON data under src/)
  listCms: (projectPath?: string) => Promise<CmsListResult>;
  readCms: (payload: CmsRelRequest) => Promise<CmsReadResult>;
  writeCms: (payload: CmsWriteRequest) => Promise<CmsOkResult>;
  createCms: (payload: CmsCreateRequest) => Promise<CmsCreateResult>;
  deleteCms: (payload: CmsRelRequest) => Promise<CmsOkResult>;
  cmsUsage: (payload: CmsRelRequest) => Promise<CmsUsageResult>;
  resolveImport: (payload?: unknown) => Promise<any>;
  cmsMeta: (projectPath?: string) => Promise<CmsMetaResult>;
  contentConfig: (payload?: unknown) => Promise<any>;

  // Variables (CSS custom properties)
  cssVariables: (projectPath?: string) => Promise<CssVariablesResult>;
  setCssVariable: (payload: Record<string, unknown>) => Promise<CssMutationResult>;
  moveCssVariables: (payload: CssProjectPath & { moves: unknown[] }) => Promise<CssMutationResult>;
  addCssVariables: (payload: CssProjectPath & { adds: unknown[] }) => Promise<CssMutationResult>;
  renameCssVariables: (payload: CssProjectPath & { renames: unknown[] }) => Promise<CssMutationResult>;
  setCssSectionTitle: (payload: Record<string, unknown>) => Promise<CssMutationResult>;
  removeCssSection: (payload: Record<string, unknown>) => Promise<CssMutationResult>;
  addCssSection: (payload: Record<string, unknown>) => Promise<CssMutationResult>;
  moveCssHeading: (payload: Record<string, unknown>) => Promise<CssMutationResult>;
  onCssChanged: (cb: () => void) => () => void;

  contentCollections: (projectPath?: string) => Promise<ContentCollectionsResult>;
  contentEntries: (payload: ContentNameRequest) => Promise<ContentEntriesResult>;
  writeContentEntry: (payload: ContentWriteEntryRequest) => Promise<ContentWriteEntryResult>;
  validateContentEntry: (payload: ContentValidateRequest) => Promise<ContentValidateResult>;
  contentTargets: (payload: ContentNameRequest) => Promise<ContentTargetsResult>;
  contentRenamePlan: (payload: ContentRenameRequest) => Promise<ContentRenamePlanResult>;
  renameContentEntry: (payload: ContentRenameRequest) => Promise<ContentRenameResult>;
  setCmsMeta: (payload: CmsSetMetaRequest) => Promise<CmsSetMetaResult>;
  onCmsChanged: (cb: () => void) => () => void;

  // Recent projects
  listRecents: (payload?: unknown) => Promise<unknown[]>;
  addRecent: (payload?: unknown) => Promise<any>;
  removeRecent: (payload?: unknown) => Promise<unknown>;
  refreshThumb: (payload?: unknown) => Promise<RecentsRefreshResult>;
  onThumbUpdated: (cb: (payload: unknown) => void) => () => void;

  // Template codec (sync — code dock HTML pane)
  serializeNodes: (nodes: unknown[]) => string;
  parseTemplate: (source: string) => { nodes: unknown[]; clean: boolean; trailingBlank?: number };

  // Pages
  readPage: (payload?: unknown) => Promise<any>;
  writePage: (payload?: unknown) => Promise<any>;
  writePageRaw: (payload?: unknown) => Promise<any>;
  createPage: (payload?: unknown) => Promise<any>;
  deletePage: (payload?: unknown) => Promise<any>;
  movePage: (payload?: unknown) => Promise<any>;
  createPageFolder: (payload?: unknown) => Promise<any>;
  renamePageFolder: (payload?: unknown) => Promise<any>;
  deletePageFolder: (payload?: unknown) => Promise<any>;
  importPathFor: (payload?: unknown) => Promise<any>;
  rebaseImport: (payload?: unknown) => Promise<any>;
  createComponent: (payload?: unknown) => Promise<any>;
  componentUsage: (payload?: unknown) => Promise<any>;
  dynamicPaths: (payload?: unknown) => Promise<any>;
  injectedRoutes: (payload?: unknown) => Promise<any>;
  sampleEntry: (payload?: unknown) => Promise<any>;

  // Dev server
  startDevServer: (payload?: unknown) => Promise<any>;
  stopDevServer: (payload?: unknown) => Promise<any>;
  diagnoseDev: (payload?: unknown) => Promise<any>;
  probeDevPage: (payload?: unknown) => Promise<any>;

  // Style panel targets
  listStyleFiles: (projectPath?: string) => Promise<StyleFilesResult>;
  listAstroStyleFiles: (projectPath?: string) => Promise<StyleFilesResult>;
  readStyleFile: (filePath: string) => Promise<StyleReadResult>;
  writeStyleFile: (payload: StyleWriteRequest) => Promise<{ ok: true }>;

  // Git
  gitInfo: (projectPath?: string) => Promise<GitInfo>;
  ghStatus: (projectPath?: string) => Promise<GitGhStatus>;
  gitInit: (projectPath?: string) => Promise<{ ok: true }>;
  gitCheckout: (payload: GitCheckoutRequest) => Promise<GitCheckoutResult>;
  previewAtCommit: (payload?: unknown) => Promise<any>;
  previewStop: (payload?: unknown) => Promise<any>;
  gitLog: (payload: GitLogRequest) => Promise<GitLogResult>;
  gitCommitFiles: (payload?: unknown) => Promise<any>;
  gitAllFiles: (payload: GitProjectPath) => Promise<GitDescribedFile[]>;
  gitStatus: (payload: GitProjectPath) => Promise<GitDescribedFile[]>;
  gitFileAt: (payload?: unknown) => Promise<any>;
  gitWorktrees: (payload: GitProjectPath) => Promise<Array<Record<string, unknown>>>;
  gitPark: (payload: GitProjectPath) => Promise<GitParkResult>;
  gitUnpark: (payload: GitProjectPath) => Promise<GitParkResult>;
  gitMerge: (payload: GitMergeRequest) => Promise<GitMergeResult>;
  gitResolveMerge: (payload: GitResolveMergeRequest) => Promise<GitMergeResult>;
  gitDeleteBranch: (payload: GitDeleteBranchRequest) => Promise<GitDeleteBranchResult>;
  gitCommit: (payload: GitCommitRequest) => Promise<{ ok: true; files?: number | null }>;
  gitRestoreFile: (payload?: unknown) => Promise<any>;
  gitRestoreProject: (payload?: unknown) => Promise<any>;
  gitPush: (payload: GitPushRequest) => Promise<{ ok: true }>;
  gitPublish: (payload: GitPublishRequest) => Promise<GitPublishResult>;

  // Framework
  frameworkRead: () => Promise<import('./framework-engine').FrameworkSettings | null>;
  frameworkWrite: (payload: FrameworkWriteRequest) => Promise<FrameworkWriteResult>;
  frameworkRemove: () => Promise<{ ok: true }>;

  // Breakpoints
  breakpointsRead: () => Promise<Breakpoint[]>;
  breakpointsWrite: (payload: BreakpointsWriteRequest) => Promise<{ ok: true }>;
  breakpointsRemove: () => Promise<{ ok: true }>;
  breakpointsListModelFiles: () => Promise<{ files: BreakpointModelFile[] }>;

  openExternal: (url: string) => Promise<unknown>;
  pendingProject: (payload?: unknown) => Promise<any>;
  closeProject: (payload?: unknown) => Promise<any>;

  // Terminal
  startTerminal: (payload?: unknown) => Promise<any>;
  resizeTerminal: (payload?: unknown) => Promise<any>;
  closeTerminal: (payload?: unknown) => Promise<any>;
  terminalInput: (id: unknown, data: unknown) => void;
  terminalAck: (id: unknown, count: unknown) => void;
  terminalClipboardImage: (bytes: unknown, mime: string) => Promise<any>;
  onTerminalData: (cb: (data: unknown) => void) => () => void;
  onTerminalExit: (cb: (data: unknown) => void) => () => void;
  onTerminalProcess: (cb: (data: unknown) => void) => () => void;

  // Events
  onPageMaybeChanged: (cb: (data?: unknown) => void) => () => void;
  onDevLog: (cb: (data: unknown) => void) => () => void;
  onDevExit: (cb: (data: unknown) => void) => () => void;
  onProgress: (cb: (data: unknown) => void) => () => void;
  onCreateLog: (cb: (chunk: unknown) => void) => () => void;
  onFsChanged: (cb: (data: unknown) => void) => () => void;

  // App preferences
  settings: (payload?: unknown) => Promise<any>;

  // Application menu events
  onMenu: (channel: MenuChannel, cb: (data?: unknown) => void) => () => void;

  nativeCopy: (payload?: unknown) => Promise<any>;
  nativePaste: (payload?: unknown) => Promise<unknown>;
  nativeUndo: (payload?: unknown) => Promise<any>;
  nativeRedo: (payload?: unknown) => Promise<any>;
}

declare global {
  interface Window {
    avb: AvbBridge;
  }
}

export const ipc = {
  project: {
    openDialog:     (payload?: unknown) => invoke(() => window.avb.openProjectDialog(payload), 'project/unknown'),
    newDialog:      (payload?: unknown) => invoke(() => window.avb.newProjectDialog(payload), 'project/unknown'),
    scaffold:       (payload?: unknown) => invoke(() => window.avb.scaffoldProject(payload), 'project/unknown'),
    createAstro:    (payload?: unknown) => invoke(() => window.avb.createAstroProject(payload), 'project/unknown'),
    parentDialog:   (payload?: unknown) => invoke(() => window.avb.parentDialog(payload), 'project/unknown'),
    createStarter:  (payload: ProjectCreateStarterRequest) => invoke(() => window.avb.createStarter(payload), 'project/unknown'),
    hasNodeModules: (payload?: unknown) => invoke(() => window.avb.hasNodeModules(payload), 'project/unknown'),
    installDeps:    (payload?: unknown) => invoke(() => window.avb.installDeps(payload), 'project/unknown'),
    scan:           (payload?: unknown) => invoke(() => window.avb.scanProject(payload), 'project/unknown'),
    listClasses:    (payload?: unknown) => invoke(() => window.avb.listProjectClasses(payload), 'project/unknown'),
    watch:          (payload?: unknown) => invoke(() => window.avb.watchProject(payload), 'project/unknown'),
    resolveImport:  (payload?: unknown) => invoke(() => window.avb.resolveImport(payload), 'project/unknown'),
    injectedRoutes: (payload?: unknown) => invoke(() => window.avb.injectedRoutes(payload), 'project/unknown'),
    pending:        (payload?: unknown) => invoke(() => window.avb.pendingProject(payload), 'project/unknown'),
    close:          (payload?: unknown) => invoke(() => window.avb.closeProject(payload), 'project/unknown'),
  },
  // Sync template codec for the code dock HTML pane (#103).
  template: {
    serializeNodes: (nodes: unknown[]) => window.avb.serializeNodes(nodes),
    parseTemplate: (source: string) => window.avb.parseTemplate(source),
  },
  page: {
    read:          (payload?: unknown) => invoke(() => window.avb.readPage(payload), 'page/unknown'),
    write:         (payload?: unknown) => invoke(() => window.avb.writePage(payload), 'page/unknown'),
    writeRaw:      (payload?: unknown) => invoke(() => window.avb.writePageRaw(payload), 'page/unknown'),
    create:        (payload?: unknown) => invoke(() => window.avb.createPage(payload), 'page/unknown'),
    delete:        (payload?: unknown) => invoke(() => window.avb.deletePage(payload), 'page/unknown'),
    move:          (payload?: unknown) => invoke(() => window.avb.movePage(payload), 'page/unknown'),
    importPathFor: (payload?: unknown) => invoke(() => window.avb.importPathFor(payload), 'page/unknown'),
    rebaseImport:  (payload?: unknown) => invoke(() => window.avb.rebaseImport(payload), 'page/unknown'),
    dynamicPaths:  (payload?: unknown) => invoke(() => window.avb.dynamicPaths(payload), 'page/unknown'),
    createFolder:  (payload?: unknown) => invoke(() => window.avb.createPageFolder(payload), 'page/unknown'),
    renameFolder:  (payload?: unknown) => invoke(() => window.avb.renamePageFolder(payload), 'page/unknown'),
    deleteFolder:  (payload?: unknown) => invoke(() => window.avb.deletePageFolder(payload), 'page/unknown'),
    onMaybeChanged: (cb: (data?: unknown) => void) => window.avb.onPageMaybeChanged(cb),
  },
  component: {
    create: (payload?: unknown) => invoke(() => window.avb.createComponent(payload), 'page/unknown'),
    usage:  (payload?: unknown) => invoke(() => window.avb.componentUsage(payload), 'page/unknown'),
  },
  assets: {
    list:        (projectPath?: string) => invoke(() => window.avb.listAssets(projectPath), 'assets/unknown'),
    pickUpload:  (payload: AssetsDestRequest) => invoke(() => window.avb.pickUploadAssets(payload), 'assets/unknown'),
    upload:      (payload: AssetsUploadRequest) => invoke(() => window.avb.uploadAssets(payload), 'assets/unknown'),
    move:        (payload: AssetsMoveRequest) => invoke(() => window.avb.moveAsset(payload), 'assets/unknown'),
    rename:      (payload: AssetsRenameRequest) => invoke(() => window.avb.renameAsset(payload), 'assets/unknown'),
    delete:      (payload: AssetsRelRequest) => invoke(() => window.avb.deleteAsset(payload), 'assets/unknown'),
    mkdir:       (payload: AssetsMkdirRequest) => invoke(() => window.avb.mkdirAssets(payload), 'assets/unknown'),
    // readText/writeText stay loosely typed — not used by panel migrate waves yet.
    readText:    (payload?: unknown) => invoke(() => window.avb.readAssetText(payload), 'assets/unknown'),
    writeText:   (payload?: unknown) => invoke(() => window.avb.writeAssetText(payload), 'assets/unknown'),
    dimensions:  (payload: AssetsDimensionsRequest) => invoke(() => window.avb.assetDimensions(payload), 'assets/unknown'),
    getFilePath: (file: File) => window.avb.getFilePath(file),
    onChanged:   (cb: () => void) => window.avb.onAssetsChanged(cb),
  },
  src: {
    readSymbolSource: (payload?: unknown) => invoke(() => window.avb.readSymbolSource(payload), 'src/unknown'),
    resolvePath:      (payload: SrcResolveRequest) => invoke(() => window.avb.resolveSourcePath(payload), 'src/unknown'),
    readText:         (payload?: unknown) => invoke(() => window.avb.readSourceText(payload), 'src/unknown'),
    writeText:        (payload?: unknown) => invoke(() => window.avb.writeSourceText(payload), 'src/unknown'),
    copySelection:    (payload?: unknown) => invoke(() => window.avb.copySelection(payload), 'src/unknown'),
  },
  style: {
    listFiles:      (projectPath?: string) => invoke(() => window.avb.listStyleFiles(projectPath), 'style/unknown'),
    listAstroFiles: (projectPath?: string) => invoke(() => window.avb.listAstroStyleFiles(projectPath), 'style/unknown'),
    readFile:       (filePath: string) => invoke(() => window.avb.readStyleFile(filePath), 'style/unknown'),
    writeFile:      (payload: StyleWriteRequest) => invoke(() => window.avb.writeStyleFile(payload), 'style/unknown'),
  },
  git: {
    info:           (projectPath?: string) => invoke(() => window.avb.gitInfo(projectPath), 'git/unknown'),
    ghStatus:       (projectPath?: string) => invoke(() => window.avb.ghStatus(projectPath), 'git/unknown'),
    init:           (projectPath?: string) => invoke(() => window.avb.gitInit(projectPath), 'git/unknown'),  // { ok: true }
    checkout:       (payload: GitCheckoutRequest) => invoke(() => window.avb.gitCheckout(payload), 'git/unknown'),
    log:            (payload: GitLogRequest) => invoke(() => window.avb.gitLog(payload), 'git/unknown'),
    commitFiles:    (payload?: unknown) => invoke(() => window.avb.gitCommitFiles(payload), 'git/unknown'),
    allFiles:       (payload: GitProjectPath) => invoke(() => window.avb.gitAllFiles(payload), 'git/unknown'),
    status:         (payload: GitProjectPath) => invoke(() => window.avb.gitStatus(payload), 'git/unknown'),
    fileAt:         (payload?: unknown) => invoke(() => window.avb.gitFileAt(payload), 'git/unknown'),
    worktrees:      (payload: GitProjectPath) => invoke(() => window.avb.gitWorktrees(payload), 'git/unknown'),
    park:           (payload: GitProjectPath) => invoke(() => window.avb.gitPark(payload), 'git/unknown'),
    unpark:         (payload: GitProjectPath) => invoke(() => window.avb.gitUnpark(payload), 'git/unknown'),
    merge:          (payload: GitMergeRequest) => invoke(() => window.avb.gitMerge(payload), 'git/unknown'),
    resolveMerge:   (payload: GitResolveMergeRequest) => invoke(() => window.avb.gitResolveMerge(payload), 'git/unknown'),
    deleteBranch:   (payload: GitDeleteBranchRequest) => invoke(() => window.avb.gitDeleteBranch(payload), 'git/unknown'),
    commit:         (payload: GitCommitRequest) => invoke(() => window.avb.gitCommit(payload), 'git/unknown'),
    restoreFile:    (payload?: unknown) => invoke(() => window.avb.gitRestoreFile(payload), 'git/unknown'),
    restoreProject: (payload?: unknown) => invoke(() => window.avb.gitRestoreProject(payload), 'git/unknown'),
    push:           (payload: GitPushRequest) => invoke(() => window.avb.gitPush(payload), 'git/unknown'),
    publish:        (payload: GitPublishRequest) => invoke(() => window.avb.gitPublish(payload), 'git/unknown'),
  },
  preview: {
    atCommit: (payload?: unknown) => invoke(() => window.avb.previewAtCommit(payload), 'preview/unknown'),
    stop:     (payload?: unknown) => invoke(() => window.avb.previewStop(payload), 'preview/unknown'),
  },
  cms: {
    list:      (projectPath?: string) => invoke(() => window.avb.listCms(projectPath), 'cms/unknown'),
    read:      (payload: CmsRelRequest) => invoke(() => window.avb.readCms(payload), 'cms/unknown'),
    write:     (payload: CmsWriteRequest) => invoke(() => window.avb.writeCms(payload), 'cms/unknown'),
    create:    (payload: CmsCreateRequest) => invoke(() => window.avb.createCms(payload), 'cms/unknown'),
    delete:    (payload: CmsRelRequest) => invoke(() => window.avb.deleteCms(payload), 'cms/unknown'),
    usage:     (payload: CmsRelRequest) => invoke(() => window.avb.cmsUsage(payload), 'cms/unknown'),
    meta:      (projectPath?: string) => invoke(() => window.avb.cmsMeta(projectPath), 'cms/unknown'),
    setMeta:   (payload: CmsSetMetaRequest) => invoke(() => window.avb.setCmsMeta(payload), 'cms/unknown'),
    onChanged: (cb: () => void) => window.avb.onCmsChanged(cb),
  },
  css: {
    variables:       (projectPath?: string) => invoke(() => window.avb.cssVariables(projectPath), 'css/unknown'),
    setVariable:     (payload: Record<string, unknown>) => invoke(() => window.avb.setCssVariable(payload), 'css/unknown'),
    moveVariables:   (payload: CssProjectPath & { moves: unknown[] }) => invoke(() => window.avb.moveCssVariables(payload), 'css/unknown'),
    addVariables:    (payload: CssProjectPath & { adds: unknown[] }) => invoke(() => window.avb.addCssVariables(payload), 'css/unknown'),
    renameVariables: (payload: CssProjectPath & { renames: unknown[] }) => invoke(() => window.avb.renameCssVariables(payload), 'css/unknown'),
    setSectionTitle: (payload: Record<string, unknown>) => invoke(() => window.avb.setCssSectionTitle(payload), 'css/unknown'),
    removeSection:   (payload: Record<string, unknown>) => invoke(() => window.avb.removeCssSection(payload), 'css/unknown'),
    addSection:      (payload: Record<string, unknown>) => invoke(() => window.avb.addCssSection(payload), 'css/unknown'),
    moveHeading:     (payload: Record<string, unknown>) => invoke(() => window.avb.moveCssHeading(payload), 'css/unknown'),
    onChanged:       (cb: () => void) => window.avb.onCssChanged(cb),
  },
  content: {
    config:        (payload?: unknown) => invoke(() => window.avb.contentConfig(payload), 'content/unknown'),
    collections:   (projectPath?: string) => invoke(() => window.avb.contentCollections(projectPath), 'content/unknown'),
    entries:       (payload: ContentNameRequest) => invoke(() => window.avb.contentEntries(payload), 'content/unknown'),
    writeEntry:    (payload: ContentWriteEntryRequest) => invoke(() => window.avb.writeContentEntry(payload), 'content/unknown'),
    validateEntry: (payload: ContentValidateRequest) => invoke(() => window.avb.validateContentEntry(payload), 'content/unknown'),
    targets:       (payload: ContentNameRequest) => invoke(() => window.avb.contentTargets(payload), 'content/unknown'),
    renamePlan:    (payload: ContentRenameRequest) => invoke(() => window.avb.contentRenamePlan(payload), 'content/unknown'),
    renameEntry:   (payload: ContentRenameRequest) => invoke(() => window.avb.renameContentEntry(payload), 'content/unknown'),
    sampleEntry:   (payload?: unknown) => invoke(() => window.avb.sampleEntry(payload), 'content/unknown'),
  },
  dev: {
    startServer: (payload?: unknown) => invoke(() => window.avb.startDevServer(payload), 'dev/unknown'),
    stopServer:  (payload?: unknown) => invoke(() => window.avb.stopDevServer(payload), 'dev/unknown'),
    diagnose:    (payload?: unknown) => invoke(() => window.avb.diagnoseDev(payload), 'dev/unknown'),
    probePage:   (payload?: unknown) => invoke(() => window.avb.probeDevPage(payload), 'dev/unknown'),
    canProbe:    () => typeof window.avb.probeDevPage === 'function' && typeof window.avb.onPageMaybeChanged === 'function',
    onLog:       (cb: (data: unknown) => void) => window.avb.onDevLog(cb),
    onExit:      (cb: (data: unknown) => void) => window.avb.onDevExit(cb),
    onProgress:  (cb: (data: unknown) => void) => window.avb.onProgress(cb),
    onCreateLog: (cb: (chunk: unknown) => void) => window.avb.onCreateLog(cb),
  },
  terminal: {
    start:          (payload?: unknown) => invoke(() => window.avb.startTerminal(payload), 'terminal/unknown'),
    resize:         (payload?: unknown) => invoke(() => window.avb.resizeTerminal(payload), 'terminal/unknown'),
    close:          (payload?: unknown) => invoke(() => window.avb.closeTerminal(payload), 'terminal/unknown'),
    input:          (id: unknown, data: unknown): void => window.avb.terminalInput(id, data),
    ack:            (id: unknown, count: unknown): void => window.avb.terminalAck(id, count),
    clipboardImage: (bytes: unknown, mime: string) => invoke(() => window.avb.terminalClipboardImage(bytes, mime), 'terminal/unknown'),
    onData:         (cb: (data: unknown) => void) => window.avb.onTerminalData(cb),
    onExit:         (cb: (data: unknown) => void) => window.avb.onTerminalExit(cb),
    onProcess:      (cb: (data: unknown) => void) => window.avb.onTerminalProcess(cb),
  },
  recents: {
    list:           (payload?: unknown) => invoke(() => window.avb.listRecents(payload), 'recents/unknown'),
    add:            (payload?: unknown) => invoke(() => window.avb.addRecent(payload), 'recents/unknown'),
    remove:         (payload?: unknown) => invoke(() => window.avb.removeRecent(payload), 'recents/unknown'),
    refreshThumb:   (payload?: unknown) => invoke(() => window.avb.refreshThumb(payload), 'recents/unknown'),
    onThumbUpdated: (cb: (payload: unknown) => void) => window.avb.onThumbUpdated(cb),
  },
  shell: {
    openExternal: (url: string) => invoke(() => window.avb.openExternal(url), 'shell/unknown'),
  },
  native: {
    copy:  (payload?: unknown) => invoke(() => window.avb.nativeCopy(payload), 'native/unknown'),
    paste: (payload?: unknown) => invoke(() => window.avb.nativePaste(payload), 'native/unknown'),
    undo:  (payload?: unknown) => invoke(() => window.avb.nativeUndo(payload), 'native/unknown'),
    redo:  (payload?: unknown) => invoke(() => window.avb.nativeRedo(payload), 'native/unknown'),
  },
  settings: {
    get: (payload?: unknown) => invoke(() => window.avb.settings(payload), 'settings/unknown'),
  },
  framework: {
    read:  () => invoke(() => window.avb.frameworkRead(), 'framework/unknown'),
    write: (payload: FrameworkWriteRequest) => invoke(() => window.avb.frameworkWrite(payload), 'framework/unknown'),
    remove: () => invoke(() => window.avb.frameworkRemove(), 'framework/unknown'),
  },
  breakpoints: {
    read:  () => invoke(() => window.avb.breakpointsRead(), 'breakpoints/unknown'),
    write: (payload: BreakpointsWriteRequest) => invoke(() => window.avb.breakpointsWrite(payload), 'breakpoints/unknown'),
    remove: () => invoke(() => window.avb.breakpointsRemove(), 'breakpoints/unknown'),
    listModelFiles: () => invoke(() => window.avb.breakpointsListModelFiles(), 'breakpoints/unknown'),
  },
  selection: {
    copy: (payload?: unknown) => invoke(() => window.avb.copySelection(payload), 'selection/unknown'),
  },
  menu: {
    on: (channel: MenuChannel, cb: (data?: unknown) => void) => window.avb.onMenu(channel, cb),
  },
  fs: {
    onChanged: (cb: (data: unknown) => void) => window.avb.onFsChanged(cb),
  },
  get platform(): 'darwin' | 'win32' | 'linux' {
    return window.avb.platform as 'darwin' | 'win32' | 'linux';
  },
};
