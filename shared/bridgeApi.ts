// The `window.bridge` contract exposed by the Electron preload script (#295) —
// shared so the main process, preload, and renderer type against the same
// surface. The `ipc` client that wraps each call in a Result and the
// `Window` augmentation that declares `bridge` stay in src/ipc.ts, since those
// belong to the consumption point, not the contract itself.
//
// Every channel's payload/result type lives in shared/ipcContracts.ts, so
// nothing at runtime — or in the type graph — depends on src/.

import type {
  ProjectDialogResult,
  ProjectCreateStarterRequest,
  ProjectCreateStarterResult,
  ContentCreateEntryRequest,
  ContentCreateEntryResult,
  ContentDeleteEntryRequest,
  ContentDeleteEntryResult,
  AssetsListResult,
  AssetsDestRequest,
  AssetsUploadRequest,
  AssetsUploadResult,
  AssetsMoveRequest,
  AssetsRenameRequest,
  AssetsMutationResult,
  AssetsRelRequest,
  AssetsMkdirRequest,
  AssetsReadTextRequest,
  AssetsReadTextResult,
  AssetsWriteTextRequest,
  SrcResolveRequest,
  SrcResolveResult,
  AssetsDimensionsRequest,
  AssetsDimensionsResult,
  CmsListResult,
  CmsRelRequest,
  CmsReadResult,
  CmsWriteRequest,
  CmsOkResult,
  CmsCreateRequest,
  CmsCreateResult,
  CmsUsageResult,
  CmsMetaResult,
  CssVariablesResult,
  CssMutationResult,
  CssProjectPath,
  CssSetVariableEdit,
  CssAddVariableEdit,
  CssMoveVariableEdit,
  CssMoveSectionEdit,
  CssSectionTitleEdit,
  CssRemoveSectionEdit,
  CssMoveHeadingEdit,
  CssAddSectionEdit,
  CssRenameVariablesPair,
  ContentCollectionsResult,
  ContentNameRequest,
  ContentEntriesResult,
  ContentWriteEntryRequest,
  ContentWriteEntryResult,
  ContentValidateRequest,
  ContentValidateResult,
  ContentTargetsResult,
  ContentRenameRequest,
  ContentRenamePlanResult,
  ContentRenameResult,
  CmsSetMetaRequest,
  CmsSetMetaResult,
  RecentsRefreshResult,
  StyleFilesResult,
  StyleReadResult,
  StyleWriteRequest,
  PageReadResult,
  PageOkResult,
  PageWriteRequest,
  PageWriteRawRequest,
  PageCreateRequest,
  PageCreateResult,
  PageMoveRequest,
  PageMoveResult,
  PageFolderDirRequest,
  PageFolderRenameRequest,
  PageDynamicPathsRequest,
  PageDynamicPathsResult,
  PageImportPathForRequest,
  PageImportPathForResult,
  PageRebaseImportRequest,
  PageRebaseImportResult,
  PageMaybeChangedData,
  ComponentCreateRequest,
  ComponentCreateResult,
  ComponentUsageRequest,
  ComponentUsageResult,
  MenuOnCallback,
  GitInfo,
  GitGhStatus,
  GitCheckoutRequest,
  GitCheckoutResult,
  GitLogRequest,
  GitLogResult,
  GitProjectPath,
  GitDescribedFile,
  GitParkResult,
  GitMergeRequest,
  GitMergeResult,
  GitResolveMergeRequest,
  GitDeleteBranchRequest,
  GitDeleteBranchResult,
  GitCommitRequest,
  GitPushRequest,
  GitPublishRequest,
  GitPublishResult,
  FrameworkWriteRequest,
  FrameworkWriteResult,
  Breakpoint,
  BreakpointsWriteRequest,
  BreakpointModelFile,
  MenuChannel,
  WpTestRequest,
  WpTestResult,
  WpSaveRequest,
  WpOkResult,
  WpIdRequest,
  WpSyncResult,
  WpEntriesRequest,
  WpCollectionsResult,
  WpSourcesResult,
  WpScaffoldProjectRequest,
  WpScaffoldProjectResult,
  WpInferSchemaRequest,
  WpInferSchemaResult,
  WpSaveSchemaRequest,
} from './ipcContracts';
import type { FrameworkSettings } from './frameworkSettings';
import type { ComponentProperties, PropertyChange } from './componentProperties';
import type { Result as SharedResult } from './result';

export interface AvbBridge {
  platform: string;

  // Project
  openProjectDialog: (payload?: unknown) => Promise<ProjectDialogResult>;
  newProjectDialog: (payload?: unknown) => Promise<ProjectDialogResult>;
  scaffoldProject: (payload?: unknown) => Promise<unknown>;
  createAstroProject: (payload?: unknown) => Promise<unknown>;
  parentDialog: (payload?: unknown) => Promise<ProjectDialogResult>;
  createStarter: (payload: ProjectCreateStarterRequest) => Promise<ProjectCreateStarterResult>;
  hasNodeModules: (payload?: unknown) => Promise<unknown>;
  installDeps: (payload?: unknown) => Promise<unknown>;
  scanProject: (payload?: unknown) => Promise<unknown>;
  listProjectClasses: (payload?: unknown) => Promise<unknown>;
  watchProject: (payload?: unknown) => Promise<unknown>;

  // Assets (public/)
  listAssets: (projectPath?: string) => Promise<AssetsListResult>;
  pickUploadAssets: (payload: AssetsDestRequest) => Promise<AssetsUploadResult>;
  uploadAssets: (payload: AssetsUploadRequest) => Promise<AssetsUploadResult>;
  moveAsset: (payload: AssetsMoveRequest) => Promise<AssetsMutationResult>;
  renameAsset: (payload: AssetsRenameRequest) => Promise<AssetsMutationResult>;
  deleteAsset: (payload: AssetsRelRequest) => Promise<AssetsMutationResult>;
  mkdirAssets: (payload: AssetsMkdirRequest) => Promise<AssetsMutationResult>;
  readAssetText: (payload: AssetsReadTextRequest) => Promise<AssetsReadTextResult>;
  writeAssetText: (payload: AssetsWriteTextRequest) => Promise<AssetsMutationResult>;
  readSymbolSource: (payload?: unknown) => Promise<unknown>;
  resolveSourcePath: (payload: SrcResolveRequest) => Promise<SrcResolveResult>;
  assetDimensions: (payload: AssetsDimensionsRequest) => Promise<AssetsDimensionsResult>;
  readSourceText: (payload?: unknown) => Promise<unknown>;
  writeSourceText: (payload?: unknown) => Promise<unknown>;
  mkdirSource: (payload?: unknown) => Promise<unknown>;
  renameSource: (payload?: unknown) => Promise<unknown>;
  removeSource: (payload?: unknown) => Promise<unknown>;
  getFilePath: (file: unknown) => string | null;
  onAssetsChanged: (cb: () => void) => () => void;

  copySelection: (payload?: unknown) => Promise<unknown>;

  // CMS (JSON data under src/)
  listCms: (projectPath?: string) => Promise<CmsListResult>;
  readCms: (payload: CmsRelRequest) => Promise<CmsReadResult>;
  writeCms: (payload: CmsWriteRequest) => Promise<CmsOkResult>;
  createCms: (payload: CmsCreateRequest) => Promise<CmsCreateResult>;
  deleteCms: (payload: CmsRelRequest) => Promise<CmsOkResult>;
  cmsUsage: (payload: CmsRelRequest) => Promise<CmsUsageResult>;
  resolveImport: (payload?: unknown) => Promise<unknown>;
  cmsMeta: (projectPath?: string) => Promise<CmsMetaResult>;
  contentConfig: (payload?: unknown) => Promise<unknown>;

  // Variables (CSS custom properties)
  cssVariables: (projectPath?: string) => Promise<CssVariablesResult>;
  setCssVariable: (edit: CssSetVariableEdit) => Promise<CssMutationResult>;
  moveCssVariables: (payload: CssProjectPath & { moves: Array<CssMoveVariableEdit | CssMoveSectionEdit> }) => Promise<CssMutationResult>;
  addCssVariables: (payload: CssProjectPath & { adds: CssAddVariableEdit[] }) => Promise<CssMutationResult>;
  renameCssVariables: (payload: CssProjectPath & { renames?: CssRenameVariablesPair[] | null }) => Promise<CssMutationResult>;
  setCssSectionTitle: (edit: CssSectionTitleEdit) => Promise<CssMutationResult>;
  removeCssSection: (edit: CssRemoveSectionEdit) => Promise<CssMutationResult>;
  addCssSection: (edit: CssAddSectionEdit) => Promise<CssMutationResult>;
  moveCssHeading: (edit: CssMoveHeadingEdit) => Promise<CssMutationResult>;
  onCssChanged: (cb: () => void) => () => void;

  contentCollections: (projectPath?: string) => Promise<ContentCollectionsResult>;
  contentEntries: (payload: ContentNameRequest) => Promise<ContentEntriesResult>;
  writeContentEntry: (payload: ContentWriteEntryRequest) => Promise<ContentWriteEntryResult>;
  validateContentEntry: (payload: ContentValidateRequest) => Promise<ContentValidateResult>;
  contentTargets: (payload: ContentNameRequest) => Promise<ContentTargetsResult>;
  contentRenamePlan: (payload: ContentRenameRequest) => Promise<ContentRenamePlanResult>;
  renameContentEntry: (payload: ContentRenameRequest) => Promise<ContentRenameResult>;
  createContentEntry: (payload: ContentCreateEntryRequest) => Promise<ContentCreateEntryResult>;
  deleteContentEntry: (payload: ContentDeleteEntryRequest) => Promise<ContentDeleteEntryResult>;
  setCmsMeta: (payload: CmsSetMetaRequest) => Promise<CmsSetMetaResult>;
  onCmsChanged: (cb: () => void) => () => void;

  // Recent projects
  listRecents: (payload?: unknown) => Promise<unknown[]>;
  addRecent: (payload?: unknown) => Promise<unknown>;
  removeRecent: (payload?: unknown) => Promise<unknown>;
  refreshThumb: (payload?: unknown) => Promise<RecentsRefreshResult>;
  onThumbUpdated: (cb: (payload: unknown) => void) => () => void;

  // Template codec (sync — code dock HTML pane)
  serializeNodes: (nodes: unknown[]) => string;
  parseTemplate: (source: string) => { nodes: unknown[]; clean: boolean; trailingBlank?: number };

  // Pages
  readPage: (payload: string) => Promise<PageReadResult>;
  writePage: (payload: PageWriteRequest) => Promise<PageOkResult>;
  writePageRaw: (payload: PageWriteRawRequest) => Promise<PageOkResult>;
  createPage: (payload: PageCreateRequest) => Promise<PageCreateResult>;
  deletePage: (pagePath: string) => Promise<PageOkResult>;
  movePage: (payload: PageMoveRequest) => Promise<PageMoveResult>;
  createPageFolder: (payload: PageFolderDirRequest) => Promise<PageOkResult>;
  renamePageFolder: (payload: PageFolderRenameRequest) => Promise<PageOkResult>;
  deletePageFolder: (payload: PageFolderDirRequest) => Promise<PageOkResult>;
  importPathFor: (payload: PageImportPathForRequest) => Promise<PageImportPathForResult>;
  rebaseImport: (payload: PageRebaseImportRequest) => Promise<PageRebaseImportResult>;
  createComponent: (payload: ComponentCreateRequest) => Promise<ComponentCreateResult>;
  componentUsage: (payload: ComponentUsageRequest) => Promise<ComponentUsageResult>;
  readComponentProperties: (payload: { projectPath: string; file: string }) => Promise<ComponentProperties>;
  editComponentProperties: (payload: { projectPath: string; file: string; source: string; change: PropertyChange }) => Promise<SharedResult<ComponentProperties>>;
  renameComponentProperty: (payload: { projectPath: string; file: string; source: string; rename: { from: string; to: string } }) => Promise<SharedResult<ComponentProperties>>;
  dynamicPaths: (payload: PageDynamicPathsRequest) => Promise<PageDynamicPathsResult>;
  injectedRoutes: (payload?: unknown) => Promise<unknown>;
  integrationsData: () => Promise<unknown>;
  sampleEntry: (payload?: unknown) => Promise<unknown>;

  // Dev server
  startDevServer: (payload?: unknown) => Promise<unknown>;
  stopDevServer: (payload?: unknown) => Promise<unknown>;
  diagnoseDev: (payload?: unknown) => Promise<unknown>;
  probeDevPage: (payload?: unknown) => Promise<unknown>;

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
  previewAtCommit: (payload?: unknown) => Promise<unknown>;
  previewStop: (payload?: unknown) => Promise<unknown>;
  gitLog: (payload: GitLogRequest) => Promise<GitLogResult>;
  gitCommitFiles: (payload?: unknown) => Promise<unknown>;
  gitAllFiles: (payload: GitProjectPath) => Promise<GitDescribedFile[]>;
  gitStatus: (payload: GitProjectPath) => Promise<GitDescribedFile[]>;
  gitFileAt: (payload?: unknown) => Promise<unknown>;
  gitWorktrees: (payload: GitProjectPath) => Promise<Array<Record<string, unknown>>>;
  gitPark: (payload: GitProjectPath) => Promise<GitParkResult>;
  gitUnpark: (payload: GitProjectPath) => Promise<GitParkResult>;
  gitMerge: (payload: GitMergeRequest) => Promise<GitMergeResult>;
  gitResolveMerge: (payload: GitResolveMergeRequest) => Promise<GitMergeResult>;
  gitDeleteBranch: (payload: GitDeleteBranchRequest) => Promise<GitDeleteBranchResult>;
  gitCommit: (payload: GitCommitRequest) => Promise<{ ok: true; files?: number | null }>;
  gitRestoreFile: (payload?: unknown) => Promise<unknown>;
  gitRestoreProject: (payload?: unknown) => Promise<unknown>;
  gitPush: (payload: GitPushRequest) => Promise<{ ok: true }>;
  gitPublish: (payload: GitPublishRequest) => Promise<GitPublishResult>;

  // Framework
  frameworkRead: () => Promise<FrameworkSettings | null>;
  frameworkWrite: (payload: FrameworkWriteRequest) => Promise<FrameworkWriteResult>;
  frameworkRemove: () => Promise<{ ok: true }>;

  // Breakpoints
  breakpointsRead: () => Promise<Breakpoint[]>;
  breakpointsWrite: (payload: BreakpointsWriteRequest) => Promise<{ ok: true }>;
  breakpointsRemove: () => Promise<{ ok: true }>;
  breakpointsListModelFiles: () => Promise<{ files: BreakpointModelFile[] }>;

  // WordPress headless connector
  wordpressInit: () => Promise<void>;
  wordpressReadSources: (payload?: unknown) => Promise<WpSourcesResult>;
  wordpressTest: (payload: WpTestRequest) => Promise<WpTestResult>;
  wordpressSave: (payload: WpSaveRequest) => Promise<WpOkResult>;
  wordpressDisable: (payload: WpIdRequest) => Promise<WpOkResult>;
  wordpressEnable: (payload: WpIdRequest) => Promise<WpOkResult>;
  wordpressRemove: (payload: WpIdRequest) => Promise<WpOkResult>;
  wordpressSync: (payload: WpIdRequest) => Promise<WpSyncResult>;
  wordpressCollections: (payload: WpEntriesRequest) => Promise<WpCollectionsResult>;
  wordpressScaffoldProject: (payload: WpScaffoldProjectRequest) => Promise<WpScaffoldProjectResult>;
  wordpressInferSchema: (payload: WpInferSchemaRequest) => Promise<WpInferSchemaResult>;
  wordpressSaveSchema: (payload: WpSaveSchemaRequest) => Promise<WpOkResult>;
  onWpChanged: (cb: () => void) => () => void;

  openExternal: (url: string) => Promise<{ ok: true }>;
  pendingProject: (payload?: unknown) => Promise<unknown>;
  closeProject: (payload?: unknown) => Promise<unknown>;

  // Terminal
  startTerminal: (payload?: unknown) => Promise<unknown>;
  resizeTerminal: (payload?: unknown) => Promise<unknown>;
  closeTerminal: (payload?: unknown) => Promise<unknown>;
  terminalInput: (id: unknown, data: unknown) => void;
  terminalAck: (id: unknown, count: unknown) => void;
  terminalClipboardImage: (bytes: unknown, mime: string) => Promise<unknown>;
  onTerminalData: (cb: (data: unknown) => void) => () => void;
  onTerminalExit: (cb: (data: unknown) => void) => () => void;
  onTerminalProcess: (cb: (data: unknown) => void) => () => void;

  // Events
  onPageMaybeChanged: (cb: (data?: PageMaybeChangedData) => void) => () => void;
  onDevLog: (cb: (data: unknown) => void) => () => void;
  onDevExit: (cb: (data: unknown) => void) => () => void;
  onProgress: (cb: (data: unknown) => void) => () => void;
  onCreateLog: (cb: (chunk: unknown) => void) => () => void;
  onFsChanged: (cb: (data: unknown) => void) => () => void;

  // App preferences
  settings: (payload?: unknown) => Promise<unknown>;

  // Application menu events
  onMenu<C extends MenuChannel>(channel: C, cb: MenuOnCallback<C>): () => void;

  nativeCopy: (payload?: unknown) => Promise<unknown>;
  nativePaste: (payload?: unknown) => Promise<unknown>;
  nativeUndo: (payload?: unknown) => Promise<unknown>;
  nativeRedo: (payload?: unknown) => Promise<unknown>;

  // Dev tools
  devDepGraph: (payload?: unknown) => Promise<unknown>;
}
