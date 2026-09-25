import type {
  ProjectDialogResult,
  ProjectCreateStarterRequest,
  ProjectCreateStarterResult,
  RecentsRefreshResult,
  SrcResolveRequest,
  SrcResolveResult,
  AssetsDimensionsRequest,
  AssetsDimensionsResult,
  AssetEntry,
  AssetsListResult,
  AssetsProjectPath,
  AssetsDestRequest,
  AssetsUploadRequest,
  AssetsMoveRequest,
  AssetsRenameRequest,
  AssetsRelRequest,
  AssetsMkdirRequest,
  AssetsMutationResult,
  AssetsUploadResult,
  GitInfo,
  GitGhStatus,
  GitDescribedFile,
  GitProjectPath,
  GitCheckoutRequest,
  GitCheckoutResult,
  GitLogRequest,
  GitLogResult,
  GitCommitRequest,
  GitMergeRequest,
  GitMergeResult,
  GitResolveMergeRequest,
  GitDeleteBranchRequest,
  GitDeleteBranchResult,
  GitParkResult,
  GitPublishRequest,
  GitPublishResult,
  GitPushRequest,
  CmsFile,
  CmsListResult,
  CmsProjectPath,
  ContentProjectPath,
  CmsRelRequest,
  CmsOkResult,
  CmsReadResult,
  CmsWriteRequest,
  CmsCreateRequest,
  CmsCreateResult,
  CmsMetaResult,
  CmsSetMetaRequest,
  CmsUsageResult,
  CmsSetMetaResult,
  ContentCollectionSummary,
  ContentCollectionsResult,
  ContentNameRequest,
  ContentEntriesResult,
  ContentWriteEntryRequest,
  ContentWriteEntryResult,
  ContentRenameResult,
  ContentValidateRequest,
  ContentValidateResult,
  ContentTargetsResult,
  ContentRenameRequest,
  ContentRenamePlanResult,
  CssProjectPath,
  CssVariablesResult,
  CssMutationResult,
  StyleFileInfo,
  StyleFilesResult,
  StyleReadResult,
  StyleWriteRequest,
  MenuChannel,
  FrameworkWriteRequest,
  FrameworkWriteResult,
  Breakpoint,
  BreakpointModelFile,
  BreakpointsWriteRequest,
} from '../shared/ipcContracts';

export * from '../shared/ipcContracts';

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export type PageErrorCode = 'page/unknown';

export type ProjectErrorCode = 'project/unknown';

export type AssetsErrorCode = 'assets/unknown';

export type SrcErrorCode = 'src/unknown';

export type StyleErrorCode = 'style/unknown';

export type GitErrorCode = 'git/unknown';

export type PreviewErrorCode = 'preview/unknown';

export type CmsErrorCode = 'cms/unknown';

export type ContentErrorCode = 'content/unknown';

export type CssErrorCode = 'css/unknown';

export type DevErrorCode = 'dev/unknown';

export type TerminalErrorCode = 'terminal/unknown';

export type RecentsErrorCode = 'recents/unknown';

export type ShellErrorCode = 'shell/unknown';

export type NativeErrorCode = 'native/unknown';

export type SettingsErrorCode = 'settings/unknown';

export type SelectionErrorCode = 'selection/unknown';

export type FrameworkErrorCode = 'framework/unknown';

export type BreakpointsErrorCode = 'breakpoints/unknown';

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

import type { AvbBridge } from '../shared/avbBridge';

export type { AvbBridge } from '../shared/avbBridge';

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
    readProperties: (payload: Parameters<AvbBridge['readComponentProperties']>[0]) => window.avb.readComponentProperties(payload),
    editProperties: (payload: Parameters<AvbBridge['editComponentProperties']>[0]) => window.avb.editComponentProperties(payload),
    renameProperty: (payload: Parameters<AvbBridge['renameComponentProperty']>[0]) => window.avb.renameComponentProperty(payload),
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
    getFilePath: (file: unknown) => window.avb.getFilePath(file),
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
