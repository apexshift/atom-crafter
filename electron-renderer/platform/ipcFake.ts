import type { BridgeApi } from '../../shared/bridgeApi';
import { DEFAULT_COLUMN_GUIDES } from '../../shared/columnGuides.ts';

const noop = () => {};
/** Default stub: resolves undefined for any BridgeApi return type. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const resolve = (..._args: unknown[]): Promise<any> => Promise.resolve(undefined);
const unsub = () => noop;

type ProjectChannels = Pick<BridgeApi,
  | 'openProjectDialog' | 'newProjectDialog' | 'scaffoldProject' | 'createAstroProject'
  | 'parentDialog' | 'createStarter' | 'createAtomDesignSystem' | 'listGithubRepos' | 'cloneGithub' | 'hasNodeModules' | 'installDeps'
  | 'scanProject' | 'listProjectClasses' | 'listMarkupClasses' | 'classesUsedElsewhere' | 'cssLayers' | 'cssLayersWrite' | 'layerUpgradeInventory' | 'watchProject' | 'resolveImport'
  | 'injectedRoutes' | 'pendingProject' | 'closeProject'
>;

export function makeProjectFakes(overrides: Partial<ProjectChannels> = {}): ProjectChannels {
  return {
    openProjectDialog: resolve, newProjectDialog: resolve, scaffoldProject: resolve,
    createAstroProject: resolve, parentDialog: resolve, createStarter: resolve,
    createAtomDesignSystem: resolve,
    listGithubRepos: resolve,
    cloneGithub: resolve,
    hasNodeModules: resolve, installDeps: resolve, scanProject: resolve,
    listProjectClasses: resolve, listMarkupClasses: resolve, classesUsedElsewhere: resolve, cssLayers: resolve, cssLayersWrite: resolve, layerUpgradeInventory: resolve, watchProject: resolve, resolveImport: resolve,
    injectedRoutes: resolve, pendingProject: resolve, closeProject: resolve,
    ...overrides,
  };
}

type PageChannels = Pick<BridgeApi,
  | 'readPage' | 'writePage' | 'writePageRaw' | 'createPage' | 'deletePage'
  | 'movePage' | 'renamePage' | 'reorderPages' | 'getPageOrder'
  | 'importPathFor' | 'rebaseImport' | 'dynamicPaths'
  | 'onPageMaybeChanged' | 'createPageFolder' | 'renamePageFolder'
  | 'deletePageFolder' | 'createComponent' | 'componentUsage' | 'createComponentFolder'
  | 'moveComponent' | 'deleteComponentFolder'
>;

export function makePageFakes(overrides: Partial<PageChannels> = {}): PageChannels {
  return {
    readPage: resolve, writePage: resolve, writePageRaw: resolve,
    createPage: resolve, deletePage: resolve, movePage: resolve, renamePage: resolve,
    reorderPages: resolve, getPageOrder: resolve,
    importPathFor: resolve, rebaseImport: resolve, dynamicPaths: resolve,
    onPageMaybeChanged: unsub,
    createPageFolder: resolve, renamePageFolder: resolve, deletePageFolder: resolve,
    createComponent: resolve, componentUsage: resolve, createComponentFolder: resolve,
    moveComponent: resolve, deleteComponentFolder: resolve,
    ...overrides,
  };
}

type AssetsChannels = Pick<BridgeApi,
  | 'listAssets' | 'pickUploadAssets' | 'uploadAssets' | 'moveAsset' | 'renameAsset'
  | 'deleteAsset' | 'mkdirAssets' | 'readAssetText' | 'writeAssetText' | 'assetDimensions'
  | 'getFilePath' | 'onAssetsChanged'
>;

export function makeAssetsFakes(overrides: Partial<AssetsChannels> = {}): AssetsChannels {
  return {
    listAssets: resolve, pickUploadAssets: resolve, uploadAssets: resolve,
    moveAsset: resolve, renameAsset: resolve, deleteAsset: resolve,
    mkdirAssets: resolve, readAssetText: resolve, writeAssetText: resolve,
    assetDimensions: resolve, getFilePath: () => null, onAssetsChanged: unsub,
    ...overrides,
  };
}

type SrcChannels = Pick<BridgeApi,
  | 'readSymbolSource' | 'resolveSourcePath' | 'readSourceText' | 'writeSourceText'
  | 'mkdirSource' | 'renameSource' | 'removeSource' | 'copySelection'
>;

export function makeSrcFakes(overrides: Partial<SrcChannels> = {}): SrcChannels {
  return {
    readSymbolSource: resolve, resolveSourcePath: resolve, readSourceText: resolve,
    writeSourceText: resolve, mkdirSource: resolve, renameSource: resolve,
    removeSource: resolve, copySelection: resolve,
    ...overrides,
  };
}

type StyleChannels = Pick<BridgeApi,
  | 'listStyleFiles' | 'listAstroStyleFiles' | 'readStyleFile' | 'writeStyleFile'
>;

export function makeStyleFakes(overrides: Partial<StyleChannels> = {}): StyleChannels {
  return {
    listStyleFiles: resolve, listAstroStyleFiles: resolve,
    readStyleFile: resolve, writeStyleFile: resolve,
    ...overrides,
  };
}

type GitChannels = Pick<BridgeApi,
  | 'gitInfo' | 'ghStatus' | 'gitInit' | 'gitCheckout' | 'gitLog' | 'gitCommitFiles'
  | 'gitAllFiles' | 'gitStatus' | 'gitFileAt' | 'gitWorktrees' | 'gitPark' | 'gitUnpark'
  | 'gitMerge' | 'gitResolveMerge' | 'gitDeleteBranch' | 'gitCommit' | 'gitRestoreFile'
  | 'gitRestoreProject' | 'gitPush' | 'gitPublish'
>;

export function makeGitFakes(overrides: Partial<GitChannels> = {}): GitChannels {
  return {
    gitInfo: resolve, ghStatus: resolve, gitInit: resolve, gitCheckout: resolve,
    gitLog: resolve, gitCommitFiles: resolve, gitAllFiles: resolve, gitStatus: resolve,
    gitFileAt: resolve, gitWorktrees: resolve, gitPark: resolve, gitUnpark: resolve,
    gitMerge: resolve, gitResolveMerge: resolve, gitDeleteBranch: resolve, gitCommit: resolve,
    gitRestoreFile: resolve, gitRestoreProject: resolve, gitPush: resolve, gitPublish: resolve,
    ...overrides,
  };
}

type PreviewChannels = Pick<BridgeApi, 'previewAtCommit' | 'previewStop'>;

export function makePreviewFakes(overrides: Partial<PreviewChannels> = {}): PreviewChannels {
  return {
    previewAtCommit: resolve, previewStop: resolve,
    ...overrides,
  };
}

type CssChannels = Pick<BridgeApi,
  | 'cssVariables' | 'setCssVariable' | 'moveCssVariables' | 'addCssVariables'
  | 'renameCssVariables' | 'setCssSectionTitle' | 'removeCssSection'
  | 'addCssSection' | 'moveCssHeading' | 'previewClassRename' | 'renameClass' | 'onCssChanged'
>;

export function makeCssFakes(overrides: Partial<CssChannels> = {}): CssChannels {
  return {
    cssVariables: resolve, setCssVariable: resolve, moveCssVariables: resolve,
    addCssVariables: resolve, renameCssVariables: resolve, setCssSectionTitle: resolve,
    removeCssSection: resolve, addCssSection: resolve, moveCssHeading: resolve,
    previewClassRename: resolve, renameClass: resolve,
    onCssChanged: unsub,
    ...overrides,
  };
}

type CmsChannels = Pick<BridgeApi,
  | 'listCms' | 'readCms' | 'writeCms' | 'createCms' | 'deleteCms'
  | 'cmsUsage' | 'cmsMeta' | 'setCmsMeta' | 'onCmsChanged'
>;

export function makeCmsFakes(overrides: Partial<CmsChannels> = {}): CmsChannels {
  return {
    listCms: resolve, readCms: resolve, writeCms: resolve, createCms: resolve,
    deleteCms: resolve, cmsUsage: resolve, cmsMeta: resolve, setCmsMeta: resolve,
    onCmsChanged: unsub,
    ...overrides,
  };
}

type ContentChannels = Pick<BridgeApi,
  | 'contentConfig' | 'contentCollections' | 'contentEntries' | 'writeContentEntry'
  | 'validateContentEntry' | 'contentTargets' | 'contentRenamePlan' | 'renameContentEntry'
  | 'sampleEntry'
>;

export function makeContentFakes(overrides: Partial<ContentChannels> = {}): ContentChannels {
  return {
    contentConfig: resolve, contentCollections: resolve, contentEntries: resolve,
    writeContentEntry: resolve, validateContentEntry: resolve, contentTargets: resolve,
    contentRenamePlan: resolve, renameContentEntry: resolve, sampleEntry: resolve,
    ...overrides,
  };
}

type DevChannels = Pick<BridgeApi,
  | 'startDevServer' | 'stopDevServer' | 'diagnoseDev' | 'probeDevPage'
  | 'onDevLog' | 'onDevExit' | 'onProgress' | 'onCreateLog'
>;

export function makeDevFakes(overrides: Partial<DevChannels> = {}): DevChannels {
  return {
    startDevServer: resolve, stopDevServer: resolve, diagnoseDev: resolve, probeDevPage: resolve,
    onDevLog: unsub, onDevExit: unsub, onProgress: unsub, onCreateLog: unsub,
    ...overrides,
  };
}

type TerminalChannels = Pick<BridgeApi,
  | 'startTerminal' | 'resizeTerminal' | 'closeTerminal'
  | 'terminalInput' | 'terminalAck' | 'terminalClipboardImage'
  | 'onTerminalData' | 'onTerminalExit' | 'onTerminalProcess'
>;

export function makeTerminalFakes(overrides: Partial<TerminalChannels> = {}): TerminalChannels {
  return {
    startTerminal: resolve, resizeTerminal: resolve, closeTerminal: resolve,
    terminalInput: noop, terminalAck: noop, terminalClipboardImage: resolve,
    onTerminalData: unsub, onTerminalExit: unsub, onTerminalProcess: unsub,
    ...overrides,
  };
}

type RecentsChannels = Pick<BridgeApi,
  | 'listRecents' | 'addRecent' | 'removeRecent' | 'refreshThumb' | 'onThumbUpdated'
>;

export function makeRecentsFakes(overrides: Partial<RecentsChannels> = {}): RecentsChannels {
  return {
    listRecents: resolve, addRecent: resolve, removeRecent: resolve,
    refreshThumb: resolve, onThumbUpdated: unsub,
    ...overrides,
  };
}

type ShellChannels = Pick<BridgeApi, 'openExternal'>;

export function makeShellFakes(overrides: Partial<ShellChannels> = {}): ShellChannels {
  return { openExternal: resolve, ...overrides };
}

type NativeChannels = Pick<BridgeApi, 'nativeCopy' | 'nativeCut' | 'nativePaste' | 'nativeUndo' | 'nativeRedo'>;

export function makeNativeFakes(overrides: Partial<NativeChannels> = {}): NativeChannels {
  return { nativeCopy: resolve, nativeCut: resolve, nativePaste: resolve, nativeUndo: resolve, nativeRedo: resolve, ...overrides };
}

type SettingsChannels = Pick<BridgeApi, 'settings'>;

export function makeSettingsFakes(overrides: Partial<SettingsChannels> = {}): SettingsChannels {
  return { settings: resolve, ...overrides };
}

type FrameworkChannels = Pick<BridgeApi, 'designSystemRead' | 'designSystemWrite' | 'designSystemRemove' | 'designSystemEntitled'>;

export function makeFrameworkFakes(overrides: Partial<FrameworkChannels> = {}): FrameworkChannels {
  return {
    designSystemRead: resolve,
    designSystemWrite: resolve,
    designSystemRemove: resolve,
    designSystemEntitled: resolve,
    ...overrides,
  };
}

type BreakpointsChannels = Pick<BridgeApi, 'breakpointsRead' | 'breakpointsWrite' | 'breakpointsRemove' | 'breakpointsListModelFiles'>;

export function makeBreakpointsFakes(overrides: Partial<BreakpointsChannels> = {}): BreakpointsChannels {
  return {
    breakpointsRead: resolve,
    breakpointsWrite: resolve,
    breakpointsRemove: resolve,
    breakpointsListModelFiles: async () => ({ files: [] }),
    ...overrides,
  };
}

type SelectionChannels = Pick<BridgeApi, 'copySelection'>;

export function makeSelectionFakes(overrides: Partial<SelectionChannels> = {}): SelectionChannels {
  return { copySelection: resolve, ...overrides };
}

type MenuChannels = Pick<BridgeApi, 'onMenu'>;

export function makeMenuFakes(overrides: Partial<MenuChannels> = {}): MenuChannels {
  return { onMenu: () => noop, ...overrides };
}

type FsChannels = Pick<BridgeApi, 'onFsChanged'>;

export function makeFsFakes(overrides: Partial<FsChannels> = {}): FsChannels {
  return { onFsChanged: unsub, ...overrides };
}

type WordpressChannels = Pick<BridgeApi,
  | 'wordpressInit' | 'wordpressReadSources' | 'wordpressTest' | 'wordpressSave' | 'wordpressDisable' | 'wordpressEnable'
  | 'wordpressRemove' | 'wordpressSync' | 'wordpressCollections' | 'wordpressScaffoldProject'
  | 'wordpressInferSchema' | 'wordpressSaveSchema' | 'onWpChanged'
>;

export function makeWordpressFakes(overrides: Partial<WordpressChannels> = {}): WordpressChannels {
  return {
    wordpressInit: resolve,
    wordpressReadSources: async () => ({ version: 1, sources: [] }),
    wordpressTest: resolve,
    wordpressSave: resolve,
    wordpressDisable: resolve,
    wordpressEnable: resolve,
    wordpressRemove: resolve,
    wordpressSync: resolve,
    wordpressCollections: async () => ({ entries: [], total: 0 }),
    wordpressScaffoldProject: resolve,
    wordpressInferSchema: resolve,
    wordpressSaveSchema: resolve,
    onWpChanged: unsub,
    ...overrides,
  };
}

export const ipcFake: BridgeApi = {
  platform: 'darwin',

  // Project
  openProjectDialog: resolve,
  newProjectDialog: resolve,
  scaffoldProject: resolve,
  createAstroProject: resolve,
  parentDialog: resolve,
  createStarter: resolve,
  createAtomDesignSystem: resolve,
  listGithubRepos: resolve,
  cloneGithub: resolve,
  hasNodeModules: resolve,
  installDeps: resolve,
  scanProject: resolve,
  listProjectClasses: resolve,
  listMarkupClasses: resolve,
  classesUsedElsewhere: resolve,
  cssLayers: resolve,
  cssLayersWrite: resolve,
  layerUpgradeInventory: resolve,
  watchProject: resolve,

  // Assets (public/)
  listAssets: resolve,
  pickUploadAssets: resolve,
  uploadAssets: resolve,
  moveAsset: resolve,
  renameAsset: resolve,
  deleteAsset: resolve,
  mkdirAssets: resolve,
  readAssetText: resolve,
  writeAssetText: resolve,
  readSymbolSource: resolve,
  resolveSourcePath: resolve,
  assetDimensions: resolve,
  readSourceText: resolve,
  writeSourceText: resolve,
  mkdirSource: resolve,
  renameSource: resolve,
  removeSource: resolve,
  getFilePath: () => null,
  onAssetsChanged: unsub,

  copySelection: resolve,

  // CMS (JSON data under src/)
  listCms: resolve,
  readCms: resolve,
  writeCms: resolve,
  createCms: resolve,
  deleteCms: resolve,
  cmsUsage: resolve,
  resolveImport: resolve,
  cmsMeta: resolve,
  contentConfig: resolve,

  // Variables (CSS custom properties)
  cssVariables: resolve,
  setCssVariable: resolve,
  moveCssVariables: resolve,
  addCssVariables: resolve,
  renameCssVariables: resolve,
  setCssSectionTitle: resolve,
  removeCssSection: resolve,
  addCssSection: resolve,
  moveCssHeading: resolve,
  previewClassRename: resolve,
  renameClass: resolve,
  onCssChanged: unsub,

  contentCollections: resolve,
  contentEntries: resolve,
  writeContentEntry: resolve,
  validateContentEntry: resolve,
  contentTargets: resolve,
  contentRenamePlan: resolve,
  renameContentEntry: resolve,
  createContentEntry: resolve,
  deleteContentEntry: resolve,
  setCmsMeta: resolve,
  onCmsChanged: unsub,

  // Recent projects
  listRecents: resolve,
  addRecent: resolve,
  removeRecent: resolve,
  refreshThumb: resolve,
  onThumbUpdated: unsub,

  // Template codec (sync)
  serializeNodes: () => '',
  parseTemplate: () => ({ nodes: [], clean: false }),

  // Pages
  readPage: resolve,
  writePage: resolve,
  writePageRaw: resolve,
  createPage: resolve,
  deletePage: resolve,
  movePage: resolve,
  renamePage: resolve,
  reorderPages: resolve,
  getPageOrder: resolve,
  createPageFolder: resolve,
  renamePageFolder: resolve,
  deletePageFolder: resolve,
  importPathFor: resolve,
  rebaseImport: resolve,
  createComponent: resolve,
  createComponentFolder: resolve,
  moveComponent: resolve,
  deleteComponentFolder: resolve,
  componentUsage: resolve,
  readComponentProperties: resolve,
  editComponentProperties: resolve,
  renameComponentProperty: resolve,
  dynamicPaths: resolve,
  injectedRoutes: resolve,
  sampleEntry: resolve,

  // Dev server
  startDevServer: resolve,
  stopDevServer: resolve,
  diagnoseDev: resolve,
  probeDevPage: resolve,

  // Style panel targets
  listStyleFiles: resolve,
  listAstroStyleFiles: resolve,
  readStyleFile: resolve,
  writeStyleFile: resolve,

  // Git
  gitInfo: resolve,
  ghStatus: resolve,
  gitInit: resolve,
  gitCheckout: resolve,
  previewAtCommit: resolve,
  previewStop: resolve,
  gitLog: resolve,
  gitCommitFiles: resolve,
  gitAllFiles: resolve,
  gitStatus: resolve,
  gitFileAt: resolve,
  gitWorktrees: resolve,
  gitPark: resolve,
  gitUnpark: resolve,
  gitMerge: resolve,
  gitResolveMerge: resolve,
  gitDeleteBranch: resolve,
  gitCommit: resolve,
  gitRestoreFile: resolve,
  gitRestoreProject: resolve,
  gitPush: resolve,
  gitPublish: resolve,

  // Framework
  designSystemRead: resolve,
  designSystemWrite: resolve,
  designSystemRemove: resolve,
  designSystemEntitled: resolve,

  // Breakpoints
  breakpointsRead: resolve,
  breakpointsWrite: resolve,
  breakpointsRemove: resolve,
  breakpointsListModelFiles: async () => ({ files: [] }),

  // Column guides
  columnGuidesRead: async () => DEFAULT_COLUMN_GUIDES,
  columnGuidesWrite: resolve,

  // WordPress headless connector
  wordpressInit: resolve,
  wordpressReadSources: async () => ({ version: 1 as const, sources: [] }),
  wordpressTest: resolve,
  wordpressSave: resolve,
  wordpressDisable: resolve,
  wordpressEnable: resolve,
  wordpressRemove: resolve,
  wordpressSync: resolve,
  wordpressCollections: async () => ({ entries: [], total: 0 }),
  wordpressScaffoldProject: resolve,
  wordpressInferSchema: resolve,
  wordpressSaveSchema: resolve,
  onWpChanged: unsub,

  openExternal: resolve,
  pendingProject: resolve,
  closeProject: resolve,

  // Terminal
  startTerminal: resolve,
  resizeTerminal: resolve,
  closeTerminal: resolve,
  terminalInput: noop,
  terminalAck: noop,
  terminalClipboardImage: resolve,
  onTerminalData: unsub,
  onTerminalExit: unsub,
  onTerminalProcess: unsub,

  // Events
  onPageMaybeChanged: unsub,
  onDevLog: unsub,
  onDevExit: unsub,
  onProgress: unsub,
  onCreateLog: unsub,
  onFsChanged: unsub,

  // App preferences
  settings: resolve,

  // Application menu events
  onMenu: () => noop,

  nativeCopy: resolve,
  nativeCut: resolve,
  nativePaste: resolve,
  nativeUndo: resolve,
  nativeRedo: resolve,
};
