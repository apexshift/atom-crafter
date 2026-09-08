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

export type MenuChannel = 'sound' | 'openProject' | 'closeProject' | 'undo' | 'redo' | 'copy' | 'paste' | 'copySelection' | 'insert';

export type IpcErrorCode = 'ipc/unknown' | PageErrorCode | ProjectErrorCode | AssetsErrorCode | SrcErrorCode | StyleErrorCode | GitErrorCode | PreviewErrorCode | CmsErrorCode | ContentErrorCode | CssErrorCode | DevErrorCode | TerminalErrorCode | RecentsErrorCode | ShellErrorCode | NativeErrorCode | SettingsErrorCode | SelectionErrorCode;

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
  openProjectDialog: (payload?: unknown) => Promise<any>;
  newProjectDialog: (payload?: unknown) => Promise<any>;
  scaffoldProject: (payload?: unknown) => Promise<any>;
  createAstroProject: (payload?: unknown) => Promise<any>;
  parentDialog: (payload?: unknown) => Promise<any>;
  createStarter: (payload?: unknown) => Promise<any>;
  hasNodeModules: (payload?: unknown) => Promise<any>;
  installDeps: (payload?: unknown) => Promise<any>;
  scanProject: (payload?: unknown) => Promise<any>;
  listProjectClasses: (payload?: unknown) => Promise<any>;
  watchProject: (payload?: unknown) => Promise<any>;

  // Assets (public/)
  listAssets: (payload?: unknown) => Promise<any>;
  pickUploadAssets: (payload?: unknown) => Promise<any>;
  uploadAssets: (payload?: unknown) => Promise<any>;
  moveAsset: (payload?: unknown) => Promise<any>;
  renameAsset: (payload?: unknown) => Promise<any>;
  deleteAsset: (payload?: unknown) => Promise<any>;
  mkdirAssets: (payload?: unknown) => Promise<any>;
  readAssetText: (payload?: unknown) => Promise<any>;
  writeAssetText: (payload?: unknown) => Promise<any>;
  readSymbolSource: (payload?: unknown) => Promise<any>;
  resolveSourcePath: (payload?: unknown) => Promise<any>;
  assetDimensions: (payload?: unknown) => Promise<any>;
  readSourceText: (payload?: unknown) => Promise<any>;
  writeSourceText: (payload?: unknown) => Promise<any>;
  getFilePath: (file: File) => string | null;
  onAssetsChanged: (cb: () => void) => () => void;

  copySelection: (payload?: unknown) => Promise<any>;

  // CMS (JSON data under src/)
  listCms: (payload?: unknown) => Promise<any>;
  readCms: (payload?: unknown) => Promise<any>;
  writeCms: (payload?: unknown) => Promise<any>;
  createCms: (payload?: unknown) => Promise<any>;
  deleteCms: (payload?: unknown) => Promise<any>;
  cmsUsage: (payload?: unknown) => Promise<any>;
  resolveImport: (payload?: unknown) => Promise<any>;
  cmsMeta: (payload?: unknown) => Promise<any>;
  contentConfig: (payload?: unknown) => Promise<any>;

  // Variables (CSS custom properties)
  cssVariables: (payload?: unknown) => Promise<any>;
  setCssVariable: (payload?: unknown) => Promise<any>;
  moveCssVariables: (payload?: unknown) => Promise<any>;
  addCssVariables: (payload?: unknown) => Promise<any>;
  renameCssVariables: (payload?: unknown) => Promise<any>;
  setCssSectionTitle: (payload?: unknown) => Promise<any>;
  removeCssSection: (payload?: unknown) => Promise<any>;
  addCssSection: (payload?: unknown) => Promise<any>;
  moveCssHeading: (payload?: unknown) => Promise<any>;
  onCssChanged: (cb: () => void) => () => void;

  contentCollections: (payload?: unknown) => Promise<any>;
  contentEntries: (payload?: unknown) => Promise<any>;
  writeContentEntry: (payload?: unknown) => Promise<any>;
  validateContentEntry: (payload?: unknown) => Promise<any>;
  contentTargets: (payload?: unknown) => Promise<any>;
  contentRenamePlan: (payload?: unknown) => Promise<any>;
  renameContentEntry: (payload?: unknown) => Promise<any>;
  setCmsMeta: (payload?: unknown) => Promise<any>;
  onCmsChanged: (cb: () => void) => () => void;

  // Recent projects
  listRecents: (payload?: unknown) => Promise<any>;
  addRecent: (payload?: unknown) => Promise<any>;
  removeRecent: (payload?: unknown) => Promise<any>;
  refreshThumb: (payload?: unknown) => Promise<any>;
  onThumbUpdated: (cb: (payload: unknown) => void) => () => void;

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
  listStyleFiles: (payload?: unknown) => Promise<any>;
  listAstroStyleFiles: (payload?: unknown) => Promise<any>;
  readStyleFile: (payload?: unknown) => Promise<any>;
  writeStyleFile: (payload?: unknown) => Promise<any>;

  // Git
  gitInfo: (payload?: unknown) => Promise<any>;
  ghStatus: (payload?: unknown) => Promise<any>;
  gitInit: (payload?: unknown) => Promise<any>;
  gitCheckout: (payload?: unknown) => Promise<any>;
  previewAtCommit: (payload?: unknown) => Promise<any>;
  previewStop: (payload?: unknown) => Promise<any>;
  gitLog: (payload?: unknown) => Promise<any>;
  gitCommitFiles: (payload?: unknown) => Promise<any>;
  gitAllFiles: (payload?: unknown) => Promise<any>;
  gitStatus: (payload?: unknown) => Promise<any>;
  gitFileAt: (payload?: unknown) => Promise<any>;
  gitWorktrees: (payload?: unknown) => Promise<any>;
  gitPark: (payload?: unknown) => Promise<any>;
  gitUnpark: (payload?: unknown) => Promise<any>;
  gitMerge: (payload?: unknown) => Promise<any>;
  gitResolveMerge: (payload?: unknown) => Promise<any>;
  gitDeleteBranch: (payload?: unknown) => Promise<any>;
  gitCommit: (payload?: unknown) => Promise<any>;
  gitRestoreFile: (payload?: unknown) => Promise<any>;
  gitRestoreProject: (payload?: unknown) => Promise<any>;
  gitPush: (payload?: unknown) => Promise<any>;
  gitPublish: (payload?: unknown) => Promise<any>;

  openExternal: (payload?: unknown) => Promise<any>;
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
  onPageMaybeChanged: (cb: () => void) => () => void;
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
  nativePaste: (payload?: unknown) => Promise<any>;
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
    createStarter:  (payload?: unknown) => invoke(() => window.avb.createStarter(payload), 'project/unknown'),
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
    list:        (payload?: unknown) => invoke(() => window.avb.listAssets(payload), 'assets/unknown'),
    pickUpload:  (payload?: unknown) => invoke(() => window.avb.pickUploadAssets(payload), 'assets/unknown'),
    upload:      (payload?: unknown) => invoke(() => window.avb.uploadAssets(payload), 'assets/unknown'),
    move:        (payload?: unknown) => invoke(() => window.avb.moveAsset(payload), 'assets/unknown'),
    rename:      (payload?: unknown) => invoke(() => window.avb.renameAsset(payload), 'assets/unknown'),
    delete:      (payload?: unknown) => invoke(() => window.avb.deleteAsset(payload), 'assets/unknown'),
    mkdir:       (payload?: unknown) => invoke(() => window.avb.mkdirAssets(payload), 'assets/unknown'),
    readText:    (payload?: unknown) => invoke(() => window.avb.readAssetText(payload), 'assets/unknown'),
    writeText:   (payload?: unknown) => invoke(() => window.avb.writeAssetText(payload), 'assets/unknown'),
    dimensions:  (payload?: unknown) => invoke(() => window.avb.assetDimensions(payload), 'assets/unknown'),
    getFilePath: (file: File) => window.avb.getFilePath(file),
    onChanged:   (cb: () => void) => window.avb.onAssetsChanged(cb),
  },
  src: {
    readSymbolSource: (payload?: unknown) => invoke(() => window.avb.readSymbolSource(payload), 'src/unknown'),
    resolvePath:      (payload?: unknown) => invoke(() => window.avb.resolveSourcePath(payload), 'src/unknown'),
    readText:         (payload?: unknown) => invoke(() => window.avb.readSourceText(payload), 'src/unknown'),
    writeText:        (payload?: unknown) => invoke(() => window.avb.writeSourceText(payload), 'src/unknown'),
    copySelection:    (payload?: unknown) => invoke(() => window.avb.copySelection(payload), 'src/unknown'),
  },
  style: {
    listFiles:      (payload?: unknown) => invoke(() => window.avb.listStyleFiles(payload), 'style/unknown'),
    listAstroFiles: (payload?: unknown) => invoke(() => window.avb.listAstroStyleFiles(payload), 'style/unknown'),
    readFile:       (payload?: unknown) => invoke(() => window.avb.readStyleFile(payload), 'style/unknown'),
    writeFile:      (payload?: unknown) => invoke(() => window.avb.writeStyleFile(payload), 'style/unknown'),
  },
  git: {
    info:           (payload?: unknown) => invoke(() => window.avb.gitInfo(payload), 'git/unknown'),
    ghStatus:       (payload?: unknown) => invoke(() => window.avb.ghStatus(payload), 'git/unknown'),
    init:           (payload?: unknown) => invoke(() => window.avb.gitInit(payload), 'git/unknown'),
    checkout:       (payload?: unknown) => invoke(() => window.avb.gitCheckout(payload), 'git/unknown'),
    log:            (payload?: unknown) => invoke(() => window.avb.gitLog(payload), 'git/unknown'),
    commitFiles:    (payload?: unknown) => invoke(() => window.avb.gitCommitFiles(payload), 'git/unknown'),
    allFiles:       (payload?: unknown) => invoke(() => window.avb.gitAllFiles(payload), 'git/unknown'),
    status:         (payload?: unknown) => invoke(() => window.avb.gitStatus(payload), 'git/unknown'),
    fileAt:         (payload?: unknown) => invoke(() => window.avb.gitFileAt(payload), 'git/unknown'),
    worktrees:      (payload?: unknown) => invoke(() => window.avb.gitWorktrees(payload), 'git/unknown'),
    park:           (payload?: unknown) => invoke(() => window.avb.gitPark(payload), 'git/unknown'),
    unpark:         (payload?: unknown) => invoke(() => window.avb.gitUnpark(payload), 'git/unknown'),
    merge:          (payload?: unknown) => invoke(() => window.avb.gitMerge(payload), 'git/unknown'),
    resolveMerge:   (payload?: unknown) => invoke(() => window.avb.gitResolveMerge(payload), 'git/unknown'),
    deleteBranch:   (payload?: unknown) => invoke(() => window.avb.gitDeleteBranch(payload), 'git/unknown'),
    commit:         (payload?: unknown) => invoke(() => window.avb.gitCommit(payload), 'git/unknown'),
    restoreFile:    (payload?: unknown) => invoke(() => window.avb.gitRestoreFile(payload), 'git/unknown'),
    restoreProject: (payload?: unknown) => invoke(() => window.avb.gitRestoreProject(payload), 'git/unknown'),
    push:           (payload?: unknown) => invoke(() => window.avb.gitPush(payload), 'git/unknown'),
    publish:        (payload?: unknown) => invoke(() => window.avb.gitPublish(payload), 'git/unknown'),
  },
  preview: {
    atCommit: (payload?: unknown) => invoke(() => window.avb.previewAtCommit(payload), 'preview/unknown'),
    stop:     (payload?: unknown) => invoke(() => window.avb.previewStop(payload), 'preview/unknown'),
  },
  cms: {
    list:      (payload?: unknown) => invoke(() => window.avb.listCms(payload), 'cms/unknown'),
    read:      (payload?: unknown) => invoke(() => window.avb.readCms(payload), 'cms/unknown'),
    write:     (payload?: unknown) => invoke(() => window.avb.writeCms(payload), 'cms/unknown'),
    create:    (payload?: unknown) => invoke(() => window.avb.createCms(payload), 'cms/unknown'),
    delete:    (payload?: unknown) => invoke(() => window.avb.deleteCms(payload), 'cms/unknown'),
    usage:     (payload?: unknown) => invoke(() => window.avb.cmsUsage(payload), 'cms/unknown'),
    meta:      (payload?: unknown) => invoke(() => window.avb.cmsMeta(payload), 'cms/unknown'),
    setMeta:   (payload?: unknown) => invoke(() => window.avb.setCmsMeta(payload), 'cms/unknown'),
    onChanged: (cb: () => void) => window.avb.onCmsChanged(cb),
  },
  css: {
    variables:       (payload?: unknown) => invoke(() => window.avb.cssVariables(payload), 'css/unknown'),
    setVariable:     (payload?: unknown) => invoke(() => window.avb.setCssVariable(payload), 'css/unknown'),
    moveVariables:   (payload?: unknown) => invoke(() => window.avb.moveCssVariables(payload), 'css/unknown'),
    addVariables:    (payload?: unknown) => invoke(() => window.avb.addCssVariables(payload), 'css/unknown'),
    renameVariables: (payload?: unknown) => invoke(() => window.avb.renameCssVariables(payload), 'css/unknown'),
    setSectionTitle: (payload?: unknown) => invoke(() => window.avb.setCssSectionTitle(payload), 'css/unknown'),
    removeSection:   (payload?: unknown) => invoke(() => window.avb.removeCssSection(payload), 'css/unknown'),
    addSection:      (payload?: unknown) => invoke(() => window.avb.addCssSection(payload), 'css/unknown'),
    moveHeading:     (payload?: unknown) => invoke(() => window.avb.moveCssHeading(payload), 'css/unknown'),
    onChanged:       (cb: () => void) => window.avb.onCssChanged(cb),
  },
  content: {
    config:        (payload?: unknown) => invoke(() => window.avb.contentConfig(payload), 'content/unknown'),
    collections:   (payload?: unknown) => invoke(() => window.avb.contentCollections(payload), 'content/unknown'),
    entries:       (payload?: unknown) => invoke(() => window.avb.contentEntries(payload), 'content/unknown'),
    writeEntry:    (payload?: unknown) => invoke(() => window.avb.writeContentEntry(payload), 'content/unknown'),
    validateEntry: (payload?: unknown) => invoke(() => window.avb.validateContentEntry(payload), 'content/unknown'),
    targets:       (payload?: unknown) => invoke(() => window.avb.contentTargets(payload), 'content/unknown'),
    renamePlan:    (payload?: unknown) => invoke(() => window.avb.contentRenamePlan(payload), 'content/unknown'),
    renameEntry:   (payload?: unknown) => invoke(() => window.avb.renameContentEntry(payload), 'content/unknown'),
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
    openExternal: (payload?: unknown) => invoke(() => window.avb.openExternal(payload), 'shell/unknown'),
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
