import type {
  WpTestRequest,
  WpSaveRequest,
  WpIdRequest,
  WpEntriesRequest,
  WpSourceEntry,
  WpSourcesResult,
  WpScaffoldProjectRequest,
  WpScaffoldProjectResult,
  WpInferSchemaRequest,
  WpInferSchemaResult,
  WpSaveSchemaRequest,
} from '../../shared/ipcContracts';

export type { WpSourceEntry, WpSourcesResult };
import type {
  ProjectDialogResult,
  ProjectClassesUsedElsewhereRequest,
  ProjectCloneGithubRequest,
  ProjectCreateAtomDesignSystemRequest,
  LayerUpgradeApplyRequest,
  LayerUpgradePlanRequest,
  LayerUpgradeReceipt,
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
  AssetsReadTextRequest,
  AssetsReadTextResult,
  AssetsWriteTextRequest,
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
  ContentCreateEntryRequest,
  ContentCreateEntryResult,
  ContentDeleteEntryRequest,
  ContentDeleteEntryResult,
  CssVariablesResult,
  CssMutationResult,
  CssSetVariableEdit,
  CssMoveVariablesRequest,
  CssAddVariablesRequest,
  CssRenameVariablesRequest,
  CssClassRenameRequest,
  CssClassRenamePreviewResult,
  CssRenameClassRequest,
  CssSectionTitleEdit,
  CssRemoveSectionEdit,
  CssMoveHeadingEdit,
  CssAddSectionEdit,
  StyleFileInfo,
  StyleFilesResult,
  StyleReadResult,
  StyleWriteRequest,
  StyleWriteResult,
  MenuChannel,
  MenuOnCallback,
  PageReadResult,
  PageOkResult,
  PageWriteResult,
  PageWriteRequest,
  PageWriteRawRequest,
  PageWriteRawResult,
  PageCreateRequest,
  PageCreateResult,
  PageMoveRequest,
  PageMoveResult,
  PageRenameRequest,
  PageReorderRequest,
  PageGetOrderRequest,
  PageOrderResult,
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
  ComponentFolderCreateRequest,
  ComponentFolderDeleteRequest,
  ComponentMoveRequest,
  ComponentMoveResult,
  ComponentUsageRequest,
  ComponentUsageResult,
  FrameworkWriteRequest,
  FrameworkWriteResult,
  Breakpoint,
  BreakpointModelFile,
  BreakpointsWriteRequest,
} from '../../shared/ipcContracts';
import type { ColumnGuidesSettings } from '../../shared/columnGuides.ts';

export * from '../../shared/ipcContracts';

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

export type FrameworkErrorCode = 'design-system/unknown';

export type BreakpointsErrorCode = 'breakpoints/unknown';

export type WordpressErrorCode = 'wordpress/unknown';

export type IpcErrorCode = 'ipc/unknown' | PageErrorCode | ProjectErrorCode | AssetsErrorCode | SrcErrorCode | StyleErrorCode | GitErrorCode | PreviewErrorCode | CmsErrorCode | ContentErrorCode | CssErrorCode | DevErrorCode | TerminalErrorCode | RecentsErrorCode | ShellErrorCode | NativeErrorCode | SettingsErrorCode | SelectionErrorCode | FrameworkErrorCode | BreakpointsErrorCode | WordpressErrorCode;

export type IpcError = { code: IpcErrorCode; message: string };

async function invoke<T>(fn: () => Promise<T>, code: IpcErrorCode = 'ipc/unknown'): Promise<Result<T, IpcError>> {
  try {
    return { ok: true, value: await fn() };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: { code, message } };
  }
}

import type { BridgeApi } from '../../shared/bridgeApi';

export type { BridgeApi } from '../../shared/bridgeApi';

declare global {
  interface Window {
    bridge: BridgeApi;
  }
}

export const ipc = {
  project: {
    openDialog:     (payload?: unknown) => invoke(() => window.bridge.openProjectDialog(payload), 'project/unknown'),
    newDialog:      (payload?: unknown) => invoke(() => window.bridge.newProjectDialog(payload), 'project/unknown'),
    scaffold:       (payload?: unknown) => invoke(() => window.bridge.scaffoldProject(payload), 'project/unknown'),
    createAstro:    (payload?: unknown) => invoke(() => window.bridge.createAstroProject(payload), 'project/unknown'),
    parentDialog:   (payload?: unknown) => invoke(() => window.bridge.parentDialog(payload), 'project/unknown'),
    createStarter:  (payload: ProjectCreateStarterRequest) => invoke(() => window.bridge.createStarter(payload), 'project/unknown'),
    createAtomDesignSystem: (payload: ProjectCreateAtomDesignSystemRequest) =>
      invoke(() => window.bridge.createAtomDesignSystem(payload), 'project/unknown'),
    listGithubRepos: () => invoke(() => window.bridge.listGithubRepos(), 'project/unknown'),
    cloneGithub: (payload: ProjectCloneGithubRequest) =>
      invoke(() => window.bridge.cloneGithub(payload), 'project/unknown'),
    hasNodeModules: (payload?: unknown) => invoke(() => window.bridge.hasNodeModules(payload), 'project/unknown'),
    installDeps:    (payload?: unknown) => invoke(() => window.bridge.installDeps(payload), 'project/unknown'),
    scan:           (payload?: unknown) => invoke(() => window.bridge.scanProject(payload), 'project/unknown'),
    listClasses:    (payload?: unknown) => invoke(() => window.bridge.listProjectClasses(payload), 'project/unknown'),
    listMarkupClasses: (payload?: unknown) => invoke(() => window.bridge.listMarkupClasses(payload), 'project/unknown'),
    classesUsedElsewhere: (payload: ProjectClassesUsedElsewhereRequest) => invoke(() => window.bridge.classesUsedElsewhere(payload), 'project/unknown'),
    watch:          (payload?: unknown) => invoke(() => window.bridge.watchProject(payload), 'project/unknown'),
    resolveImport:  (payload?: unknown) => invoke(() => window.bridge.resolveImport(payload), 'project/unknown'),
    injectedRoutes: (payload?: unknown) => invoke(() => window.bridge.injectedRoutes(payload), 'project/unknown'),
    pending:        (payload?: unknown) => invoke(() => window.bridge.pendingProject(payload), 'project/unknown'),
    close:          (payload?: unknown) => invoke(() => window.bridge.closeProject(payload), 'project/unknown'),
  },
  // Sync template codec for the code dock HTML pane (#103).
  template: {
    serializeNodes: (nodes: unknown[]) => window.bridge.serializeNodes(nodes),
    parseTemplate: (source: string) => window.bridge.parseTemplate(source),
  },
  page: {
    read:          (payload: string) => invoke<PageReadResult>(() => window.bridge.readPage(payload), 'page/unknown'),
    write:         (payload: PageWriteRequest) => invoke<PageWriteResult>(() => window.bridge.writePage(payload), 'page/unknown'),
    writeRaw:      (payload: PageWriteRawRequest) => invoke<PageWriteRawResult>(() => window.bridge.writePageRaw(payload), 'page/unknown'),
    create:        (payload: PageCreateRequest) => invoke<PageCreateResult>(() => window.bridge.createPage(payload), 'page/unknown'),
    delete:        (pagePath: string) => invoke<PageOkResult>(() => window.bridge.deletePage(pagePath), 'page/unknown'),
    move:          (payload: PageMoveRequest) => invoke<PageMoveResult>(() => window.bridge.movePage(payload), 'page/unknown'),
    rename:        (payload: PageRenameRequest) => window.bridge.renamePage(payload),
    reorder:       (payload: PageReorderRequest) => invoke<PageOrderResult>(() => window.bridge.reorderPages(payload), 'page/unknown'),
    getOrder:      (payload?: PageGetOrderRequest) => invoke<PageOrderResult>(() => window.bridge.getPageOrder(payload ?? {}), 'page/unknown'),
    importPathFor: (payload: PageImportPathForRequest) => invoke<PageImportPathForResult>(() => window.bridge.importPathFor(payload), 'page/unknown'),
    rebaseImport:  (payload: PageRebaseImportRequest) => invoke<PageRebaseImportResult>(() => window.bridge.rebaseImport(payload), 'page/unknown'),
    dynamicPaths:  (payload: PageDynamicPathsRequest) => invoke<PageDynamicPathsResult>(() => window.bridge.dynamicPaths(payload), 'page/unknown'),
    createFolder:  (payload: PageFolderDirRequest) => invoke<PageOkResult>(() => window.bridge.createPageFolder(payload), 'page/unknown'),
    renameFolder:  (payload: PageFolderRenameRequest) => invoke<PageOkResult>(() => window.bridge.renamePageFolder(payload), 'page/unknown'),
    deleteFolder:  (payload: PageFolderDirRequest) => invoke<PageOkResult>(() => window.bridge.deletePageFolder(payload), 'page/unknown'),
    onMaybeChanged: (cb: (data?: PageMaybeChangedData) => void) => window.bridge.onPageMaybeChanged(cb),
  },
  component: {
    create: (payload: ComponentCreateRequest) => invoke<ComponentCreateResult>(() => window.bridge.createComponent(payload), 'page/unknown'),
    createFolder: (payload: ComponentFolderCreateRequest) => invoke<PageOkResult>(() => window.bridge.createComponentFolder(payload), 'page/unknown'),
    move: (payload: ComponentMoveRequest) => invoke<ComponentMoveResult>(() => window.bridge.moveComponent(payload), 'page/unknown'),
    deleteFolder: (payload: ComponentFolderDeleteRequest) => invoke<PageOkResult>(() => window.bridge.deleteComponentFolder(payload), 'page/unknown'),
    usage:  (payload: ComponentUsageRequest) => invoke<ComponentUsageResult>(() => window.bridge.componentUsage(payload), 'page/unknown'),
    readProperties: (payload: Parameters<BridgeApi['readComponentProperties']>[0]) => window.bridge.readComponentProperties(payload),
    editProperties: (payload: Parameters<BridgeApi['editComponentProperties']>[0]) => window.bridge.editComponentProperties(payload),
    renameProperty: (payload: Parameters<BridgeApi['renameComponentProperty']>[0]) => window.bridge.renameComponentProperty(payload),
  },
  assets: {
    list:        (projectPath?: string) => invoke(() => window.bridge.listAssets(projectPath), 'assets/unknown'),
    pickUpload:  (payload: AssetsDestRequest) => invoke(() => window.bridge.pickUploadAssets(payload), 'assets/unknown'),
    upload:      (payload: AssetsUploadRequest) => invoke(() => window.bridge.uploadAssets(payload), 'assets/unknown'),
    move:        (payload: AssetsMoveRequest) => invoke(() => window.bridge.moveAsset(payload), 'assets/unknown'),
    rename:      (payload: AssetsRenameRequest) => invoke(() => window.bridge.renameAsset(payload), 'assets/unknown'),
    delete:      (payload: AssetsRelRequest) => invoke(() => window.bridge.deleteAsset(payload), 'assets/unknown'),
    mkdir:       (payload: AssetsMkdirRequest) => invoke(() => window.bridge.mkdirAssets(payload), 'assets/unknown'),
    readText:    (payload: AssetsReadTextRequest) => invoke(() => window.bridge.readAssetText(payload), 'assets/unknown'),
    writeText:   (payload: AssetsWriteTextRequest) => invoke(() => window.bridge.writeAssetText(payload), 'assets/unknown'),
    dimensions:  (payload: AssetsDimensionsRequest) => invoke(() => window.bridge.assetDimensions(payload), 'assets/unknown'),
    getFilePath: (file: File) => window.bridge.getFilePath(file),
    onChanged:   (cb: () => void) => window.bridge.onAssetsChanged(cb),
  },
  src: {
    readSymbolSource: (payload?: unknown) => invoke(() => window.bridge.readSymbolSource(payload), 'src/unknown'),
    resolvePath:      (payload: SrcResolveRequest) => invoke(() => window.bridge.resolveSourcePath(payload), 'src/unknown'),
    readText:         (payload?: unknown) => invoke(() => window.bridge.readSourceText(payload), 'src/unknown'),
    writeText:        (payload?: unknown) => invoke(() => window.bridge.writeSourceText(payload), 'src/unknown'),
    mkdir:            (payload?: unknown) => invoke(() => window.bridge.mkdirSource(payload), 'src/unknown'),
    rename:           (payload?: unknown) => invoke(() => window.bridge.renameSource(payload), 'src/unknown'),
    remove:           (payload?: unknown) => invoke(() => window.bridge.removeSource(payload), 'src/unknown'),
    copySelection:    (payload?: unknown) => invoke(() => window.bridge.copySelection(payload), 'src/unknown'),
  },
  style: {
    listFiles:      (projectPath?: string) => invoke(() => window.bridge.listStyleFiles(projectPath), 'style/unknown'),
    listAstroFiles: (projectPath?: string) => invoke(() => window.bridge.listAstroStyleFiles(projectPath), 'style/unknown'),
    readFile:       (filePath: string) => invoke(() => window.bridge.readStyleFile(filePath), 'style/unknown'),
    writeFile:      (payload: StyleWriteRequest) => invoke<StyleWriteResult>(() => window.bridge.writeStyleFile(payload), 'style/unknown'),
  },
  git: {
    info:           (projectPath?: string) => invoke(() => window.bridge.gitInfo(projectPath), 'git/unknown'),
    ghStatus:       (projectPath?: string) => invoke(() => window.bridge.ghStatus(projectPath), 'git/unknown'),
    init:           (projectPath?: string) => invoke(() => window.bridge.gitInit(projectPath), 'git/unknown'),  // { ok: true }
    checkout:       (payload: GitCheckoutRequest) => invoke(() => window.bridge.gitCheckout(payload), 'git/unknown'),
    log:            (payload: GitLogRequest) => invoke(() => window.bridge.gitLog(payload), 'git/unknown'),
    commitFiles:    (payload?: unknown) => invoke(() => window.bridge.gitCommitFiles(payload), 'git/unknown'),
    allFiles:       (payload: GitProjectPath) => invoke(() => window.bridge.gitAllFiles(payload), 'git/unknown'),
    status:         (payload: GitProjectPath) => invoke(() => window.bridge.gitStatus(payload), 'git/unknown'),
    fileAt:         (payload?: unknown) => invoke(() => window.bridge.gitFileAt(payload), 'git/unknown'),
    worktrees:      (payload: GitProjectPath) => invoke(() => window.bridge.gitWorktrees(payload), 'git/unknown'),
    park:           (payload: GitProjectPath) => invoke(() => window.bridge.gitPark(payload), 'git/unknown'),
    unpark:         (payload: GitProjectPath) => invoke(() => window.bridge.gitUnpark(payload), 'git/unknown'),
    merge:          (payload: GitMergeRequest) => invoke(() => window.bridge.gitMerge(payload), 'git/unknown'),
    resolveMerge:   (payload: GitResolveMergeRequest) => invoke(() => window.bridge.gitResolveMerge(payload), 'git/unknown'),
    deleteBranch:   (payload: GitDeleteBranchRequest) => invoke(() => window.bridge.gitDeleteBranch(payload), 'git/unknown'),
    commit:         (payload: GitCommitRequest) => invoke(() => window.bridge.gitCommit(payload), 'git/unknown'),
    restoreFile:    (payload?: unknown) => invoke(() => window.bridge.gitRestoreFile(payload), 'git/unknown'),
    restoreProject: (payload?: unknown) => invoke(() => window.bridge.gitRestoreProject(payload), 'git/unknown'),
    push:           (payload: GitPushRequest) => invoke(() => window.bridge.gitPush(payload), 'git/unknown'),
    publish:        (payload: GitPublishRequest) => invoke(() => window.bridge.gitPublish(payload), 'git/unknown'),
  },
  preview: {
    atCommit: (payload?: unknown) => invoke(() => window.bridge.previewAtCommit(payload), 'preview/unknown'),
    stop:     (payload?: unknown) => invoke(() => window.bridge.previewStop(payload), 'preview/unknown'),
  },
  cms: {
    list:      (projectPath?: string) => invoke(() => window.bridge.listCms(projectPath), 'cms/unknown'),
    read:      (payload: CmsRelRequest) => invoke(() => window.bridge.readCms(payload), 'cms/unknown'),
    write:     (payload: CmsWriteRequest) => invoke(() => window.bridge.writeCms(payload), 'cms/unknown'),
    create:    (payload: CmsCreateRequest) => invoke(() => window.bridge.createCms(payload), 'cms/unknown'),
    delete:    (payload: CmsRelRequest) => invoke(() => window.bridge.deleteCms(payload), 'cms/unknown'),
    usage:     (payload: CmsRelRequest) => invoke(() => window.bridge.cmsUsage(payload), 'cms/unknown'),
    meta:      (projectPath?: string) => invoke(() => window.bridge.cmsMeta(projectPath), 'cms/unknown'),
    setMeta:   (payload: CmsSetMetaRequest) => invoke(() => window.bridge.setCmsMeta(payload), 'cms/unknown'),
    onChanged: (cb: () => void) => window.bridge.onCmsChanged(cb),
  },
  css: {
    variables:       (projectPath?: string) => invoke<CssVariablesResult>(() => window.bridge.cssVariables(projectPath), 'css/unknown'),
    setVariable:     (edit: CssSetVariableEdit) => invoke<CssMutationResult>(() => window.bridge.setCssVariable(edit), 'css/unknown'),
    moveVariables:   (payload: CssMoveVariablesRequest) => invoke<CssMutationResult>(() => window.bridge.moveCssVariables(payload), 'css/unknown'),
    addVariables:    (payload: CssAddVariablesRequest) => invoke<CssMutationResult>(() => window.bridge.addCssVariables(payload), 'css/unknown'),
    renameVariables: (payload: CssRenameVariablesRequest) => invoke<CssMutationResult>(() => window.bridge.renameCssVariables(payload), 'css/unknown'),
    setSectionTitle: (edit: CssSectionTitleEdit) => invoke<CssMutationResult>(() => window.bridge.setCssSectionTitle(edit), 'css/unknown'),
    removeSection:   (edit: CssRemoveSectionEdit) => invoke<CssMutationResult>(() => window.bridge.removeCssSection(edit), 'css/unknown'),
    addSection:      (edit: CssAddSectionEdit) => invoke<CssMutationResult>(() => window.bridge.addCssSection(edit), 'css/unknown'),
    moveHeading:     (edit: CssMoveHeadingEdit) => invoke<CssMutationResult>(() => window.bridge.moveCssHeading(edit), 'css/unknown'),
    previewClassRename: (payload: CssClassRenameRequest) => invoke<CssClassRenamePreviewResult>(() => window.bridge.previewClassRename(payload), 'css/unknown'),
    renameClass:     (payload: CssRenameClassRequest) => invoke<CssMutationResult>(() => window.bridge.renameClass(payload), 'css/unknown'),
    onChanged:       (cb: () => void) => window.bridge.onCssChanged(cb),
  },
  content: {
    config:        (payload?: unknown) => invoke(() => window.bridge.contentConfig(payload), 'content/unknown'),
    collections:   (projectPath?: string) => invoke(() => window.bridge.contentCollections(projectPath), 'content/unknown'),
    entries:       (payload: ContentNameRequest) => invoke(() => window.bridge.contentEntries(payload), 'content/unknown'),
    writeEntry:    (payload: ContentWriteEntryRequest) => invoke(() => window.bridge.writeContentEntry(payload), 'content/unknown'),
    validateEntry: (payload: ContentValidateRequest) => invoke(() => window.bridge.validateContentEntry(payload), 'content/unknown'),
    targets:       (payload: ContentNameRequest) => invoke(() => window.bridge.contentTargets(payload), 'content/unknown'),
    renamePlan:    (payload: ContentRenameRequest) => invoke(() => window.bridge.contentRenamePlan(payload), 'content/unknown'),
    renameEntry:   (payload: ContentRenameRequest) => invoke(() => window.bridge.renameContentEntry(payload), 'content/unknown'),
    sampleEntry:   (payload?: unknown) => invoke(() => window.bridge.sampleEntry(payload), 'content/unknown'),
    createEntry:   (payload: ContentCreateEntryRequest) => invoke<ContentCreateEntryResult>(() => window.bridge.createContentEntry(payload), 'content/unknown'),
    deleteEntry:   (payload: ContentDeleteEntryRequest) => invoke<ContentDeleteEntryResult>(() => window.bridge.deleteContentEntry(payload), 'content/unknown'),
  },
  dev: {
    startServer: (payload?: unknown) => invoke(() => window.bridge.startDevServer(payload), 'dev/unknown'),
    stopServer:  (payload?: unknown) => invoke(() => window.bridge.stopDevServer(payload), 'dev/unknown'),
    diagnose:    (payload?: unknown) => invoke(() => window.bridge.diagnoseDev(payload), 'dev/unknown'),
    probePage:   (payload?: unknown) => invoke(() => window.bridge.probeDevPage(payload), 'dev/unknown'),
    canProbe:    () => typeof window.bridge?.probeDevPage === 'function' && typeof window.bridge?.onPageMaybeChanged === 'function',
    onLog:       (cb: (data: unknown) => void) => window.bridge?.onDevLog(cb) ?? (() => {}),
    onExit:      (cb: (data: unknown) => void) => window.bridge?.onDevExit(cb) ?? (() => {}),
    onProgress:  (cb: (data: unknown) => void) => window.bridge?.onProgress(cb) ?? (() => {}),
    onCreateLog: (cb: (chunk: unknown) => void) => window.bridge?.onCreateLog(cb) ?? (() => {}),
  },
  terminal: {
    start:          (payload?: unknown) => invoke(() => window.bridge.startTerminal(payload), 'terminal/unknown'),
    resize:         (payload?: unknown) => invoke(() => window.bridge.resizeTerminal(payload), 'terminal/unknown'),
    close:          (payload?: unknown) => invoke(() => window.bridge.closeTerminal(payload), 'terminal/unknown'),
    input:          (id: unknown, data: unknown): void => window.bridge.terminalInput(id, data),
    ack:            (id: unknown, count: unknown): void => window.bridge.terminalAck(id, count),
    clipboardImage: (bytes: unknown, mime: string) => invoke(() => window.bridge.terminalClipboardImage(bytes, mime), 'terminal/unknown'),
    onData:         (cb: (data: unknown) => void) => window.bridge.onTerminalData(cb),
    onExit:         (cb: (data: unknown) => void) => window.bridge.onTerminalExit(cb),
    onProcess:      (cb: (data: unknown) => void) => window.bridge.onTerminalProcess(cb),
  },
  recents: {
    list:           (payload?: unknown) => invoke(() => window.bridge.listRecents(payload), 'recents/unknown'),
    add:            (payload?: unknown) => invoke(() => window.bridge.addRecent(payload), 'recents/unknown'),
    remove:         (payload?: unknown) => invoke(() => window.bridge.removeRecent(payload), 'recents/unknown'),
    refreshThumb:   (payload?: unknown) => invoke(() => window.bridge.refreshThumb(payload), 'recents/unknown'),
    onThumbUpdated: (cb: (payload: unknown) => void) => window.bridge.onThumbUpdated(cb),
  },
  shell: {
    openExternal: (url: string) => invoke(() => window.bridge.openExternal(url), 'shell/unknown'),
  },
  native: {
    copy:  (payload?: unknown) => invoke(() => window.bridge.nativeCopy(payload), 'native/unknown'),
    paste: (payload?: unknown) => invoke(() => window.bridge.nativePaste(payload), 'native/unknown'),
    undo:  (payload?: unknown) => invoke(() => window.bridge.nativeUndo(payload), 'native/unknown'),
    redo:  (payload?: unknown) => invoke(() => window.bridge.nativeRedo(payload), 'native/unknown'),
  },
  settings: {
    get: (payload?: unknown) => invoke(() => window.bridge.settings(payload), 'settings/unknown'),
  },
  designSystem: {
    read:  () => invoke(() => window.bridge.designSystemRead(), 'design-system/unknown'),
    write: (payload: FrameworkWriteRequest) => invoke(() => window.bridge.designSystemWrite(payload), 'design-system/unknown'),
    remove: () => invoke(() => window.bridge.designSystemRemove(), 'design-system/unknown'),
    entitled: (projectPath?: string) => invoke(() => window.bridge.designSystemEntitled(projectPath), 'design-system/unknown'),
  },
  layerUpgrade: {
    plan:    (payload: LayerUpgradePlanRequest) => invoke(() => window.bridge.layerUpgradePlan(payload)),
    apply:   (payload: LayerUpgradeApplyRequest) => invoke(() => window.bridge.layerUpgradeApply(payload)),
    restore: (payload: LayerUpgradeReceipt) => invoke(() => window.bridge.layerUpgradeRestore(payload)),
    decline: () => invoke(() => window.bridge.layerUpgradeDecline()),
  },
  breakpoints: {
    read:  () => invoke(() => window.bridge.breakpointsRead(), 'breakpoints/unknown'),
    write: (payload: BreakpointsWriteRequest) => invoke(() => window.bridge.breakpointsWrite(payload), 'breakpoints/unknown'),
    remove: () => invoke(() => window.bridge.breakpointsRemove(), 'breakpoints/unknown'),
    listModelFiles: () => invoke(() => window.bridge.breakpointsListModelFiles(), 'breakpoints/unknown'),
  },
  columnGuides: {
    read:  () => invoke(() => window.bridge.columnGuidesRead(), 'ipc/unknown'),
    write: (payload: ColumnGuidesSettings) => invoke(() => window.bridge.columnGuidesWrite(payload), 'ipc/unknown'),
  },
  wordpress: {
    init:        () => typeof window.bridge?.wordpressInit === 'function' ? invoke(() => window.bridge.wordpressInit(), 'wordpress/unknown') : Promise.resolve({ ok: true as const, value: undefined }),
    readSources: () => invoke(() => window.bridge.wordpressReadSources(), 'wordpress/unknown'),
    test:        (payload: WpTestRequest) => invoke(() => window.bridge.wordpressTest(payload), 'wordpress/unknown'),
    save:        (payload: WpSaveRequest) => invoke(() => window.bridge.wordpressSave(payload), 'wordpress/unknown'),
    disable:     (payload: WpIdRequest) => invoke(() => window.bridge.wordpressDisable(payload), 'wordpress/unknown'),
    enable:      (payload: WpIdRequest) => invoke(() => window.bridge.wordpressEnable(payload), 'wordpress/unknown'),
    remove:      (payload: WpIdRequest) => invoke(() => window.bridge.wordpressRemove(payload), 'wordpress/unknown'),
    sync:        (payload: WpIdRequest) => invoke(() => window.bridge.wordpressSync(payload), 'wordpress/unknown'),
    collections:      (payload: WpEntriesRequest) => invoke(() => window.bridge.wordpressCollections(payload), 'wordpress/unknown'),
    scaffoldProject:  (payload: WpScaffoldProjectRequest) => invoke<WpScaffoldProjectResult>(() => window.bridge.wordpressScaffoldProject(payload), 'wordpress/unknown'),
    inferSchema:      (payload: WpInferSchemaRequest) => invoke<WpInferSchemaResult>(() => window.bridge.wordpressInferSchema(payload), 'wordpress/unknown'),
    saveSchema:       (payload: WpSaveSchemaRequest) => invoke(() => window.bridge.wordpressSaveSchema(payload), 'wordpress/unknown'),
    onChanged:        (cb: () => void) => typeof window.bridge?.onWpChanged === 'function' ? window.bridge.onWpChanged(cb) : () => {},
  },
  selection: {
    copy: (payload?: unknown) => invoke(() => window.bridge.copySelection(payload), 'selection/unknown'),
  },
  menu: {
    on: <C extends MenuChannel>(channel: C, cb: MenuOnCallback<C>) => window.bridge.onMenu(channel, cb),
  },
  fs: {
    onChanged: (cb: (data: unknown) => void) => window.bridge.onFsChanged(cb),
  },
  get platform(): 'darwin' | 'win32' | 'linux' {
    // eslint-disable-next-line local/no-unvalidated-assertion
    return window.bridge.platform as 'darwin' | 'win32' | 'linux';
  },
};
