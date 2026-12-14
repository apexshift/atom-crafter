import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { start } from '../frame/canvasDomEngine.js';
import type { BridgeApi } from '../shared/bridgeApi.js';
import type { Invoke, IpcChannel, IpcResponse, StyleWriteRequest, StyleWriteResult } from '../shared/ipcContracts.js';

// Preview iframes (nodeIntegrationInSubFrames runs this preload in them too):
// don't expose the app API to the previewed site — just report the page's
// content height to the app so the canvas view can size frames to the page.
if (!process.isMainFrame) {
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
}

if (process.isMainFrame) {
  // OS drag-and-drop file objects and IPC replies alike are shaped by their
  // channel, not by this file — every payload/result type is described once in
  // shared/bridgeApi.ts (BridgeApi) and shared/ipcContracts.ts. `invoke` is the
  // dumb relay every simple channel goes through; the few methods with their
  // own shape (getFilePath, the terminal, the template codec) are written out
  // below it.
  const invoke =
    (channel: string) =>
    (payload?: unknown): Promise<unknown> =>
      ipcRenderer.invoke(channel, payload);
  // Channels in IpcChannels get a relay typed by channel name; `satisfies`
  // below checks each bridge method is wired to the channel whose shapes it
  // promises (#688 D6a).
  const relay =
    <C extends IpcChannel>(channel: C): Invoke<C> =>
    (payload) =>
      // eslint-disable-next-line local/no-unvalidated-assertion -- `invoke` returns `any`; main answers this channel through `handle<C>` (ipcHandle.ts), typed by the same IpcChannels map, so the shape is enforced at compile time on both ends.
      ipcRenderer.invoke(channel, payload) as Promise<IpcResponse<C>>;

  const pages = {
    readPage: relay('page:read'),
    writePage: relay('page:write'),
    writePageRaw: relay('page:writeRaw'),
    createPage: relay('page:create'),
    deletePage: relay('page:delete'),
    movePage: relay('page:move'),
    renamePage: relay('page:rename'),
    reorderPages: relay('page:reorder'),
    getPageOrder: relay('page:getOrder'),
    createPageFolder: relay('pagefolder:create'),
    renamePageFolder: relay('pagefolder:rename'),
    deletePageFolder: relay('pagefolder:delete'),
    createComponentFolder: relay('componentfolder:create'),
    moveComponent: relay('component:move'),
    deleteComponentFolder: relay('componentfolder:delete'),
    importPathFor: relay('page:importPathFor'),
    rebaseImport: relay('page:rebaseImport'),
    dynamicPaths: relay('page:dynamicPaths'),
  } satisfies Pick<
    BridgeApi,
    | 'readPage' | 'writePage' | 'writePageRaw' | 'createPage' | 'deletePage'
    | 'movePage' | 'renamePage' | 'reorderPages' | 'getPageOrder'
    | 'createPageFolder' | 'renamePageFolder' | 'deletePageFolder'
    | 'createComponentFolder' | 'moveComponent' | 'deleteComponentFolder'
    | 'importPathFor' | 'rebaseImport' | 'dynamicPaths'
  >;

  const cssVariables = {
    cssVariables: relay('css:variables'),
    setCssVariable: relay('css:setVariable'),
    moveCssVariables: relay('css:moveVariables'),
    addCssVariables: relay('css:addVariables'),
    renameCssVariables: relay('css:renameVariables'),
    setCssSectionTitle: relay('css:setSectionTitle'),
    removeCssSection: relay('css:removeSection'),
    addCssSection: relay('css:addSection'),
    moveCssHeading: relay('css:moveHeading'),
    previewClassRename: relay('css:previewClassRename'),
    renameClass: relay('css:renameClass'),
  } satisfies Pick<
    BridgeApi,
    | 'cssVariables' | 'setCssVariable' | 'moveCssVariables' | 'addCssVariables'
    | 'renameCssVariables' | 'setCssSectionTitle' | 'removeCssSection'
    | 'addCssSection' | 'moveCssHeading' | 'previewClassRename' | 'renameClass'
  >;

  contextBridge.exposeInMainWorld('bridge', {
    platform: process.platform,

    // Project
    openProjectDialog: invoke('project:openDialog'),
    newProjectDialog: invoke('project:newDialog'),
    scaffoldProject: invoke('project:scaffold'),
    createAstroProject: invoke('project:createAstro'),
    parentDialog: invoke('project:parentDialog'),
    createStarter: invoke('project:createStarter'),
    createAtomDesignSystem: invoke('project:createAtomDesignSystem'),
    listGithubRepos: invoke('project:listGithubRepos'),
    cloneGithub: invoke('project:cloneGithub'),
    hasNodeModules: invoke('project:hasNodeModules'),
    installDeps: invoke('project:install'),
    scanProject: invoke('project:scan'),
    listProjectClasses: invoke('project:classes'),
    listMarkupClasses: invoke('project:markupClasses'),
    classesUsedElsewhere: invoke('project:classesUsedElsewhere'),
    watchProject: invoke('watch:start'),

    // Assets (public/)
    listAssets: invoke('assets:list'),
    pickUploadAssets: invoke('assets:pickUpload'),
    uploadAssets: invoke('assets:upload'),
    moveAsset: invoke('assets:move'),
    renameAsset: invoke('assets:rename'),
    deleteAsset: invoke('assets:delete'),
    mkdirAssets: invoke('assets:mkdir'),
    readAssetText: invoke('assets:readText'),
    writeAssetText: invoke('assets:writeText'),
    // The source file an imported symbol is defined in — data files, consts,
    // anything the page pulls values from.
    readSymbolSource: invoke('src:readSymbol'),
    resolveSourcePath: invoke('src:resolvePath'),
    assetDimensions: invoke('assets:dimensions'),
    readSourceText: invoke('src:readText'),
    writeSourceText: invoke('src:writeText'),
    mkdirSource: invoke('src:mkdir'),
    renameSource: invoke('src:rename'),
    removeSource: invoke('src:remove'),
    // OS drag-and-drop: resolve a DOM File to its filesystem path.
    getFilePath: (file: unknown): string | null => {
      // Not narrowed to `instanceof File`: webUtils.getPathForFile exists
      // precisely to resolve File objects that can fail an instanceof check
      // across realms, so any object-shaped value gets a real attempt before
      // falling back to a duck-typed `.path`.
      if (typeof file === 'object' && file !== null) {
        try {
          return webUtils.getPathForFile(file as File);
        } catch {
          /* not a File webUtils can resolve — fall through to the raw path below */
        }
        if ('path' in file && typeof file.path === 'string') {
          return file.path;
        }
      }
      return null;
    },
    onAssetsChanged: (cb: () => void) => {
      const listener = () => cb();
      ipcRenderer.on('assets:changed', listener);
      return () => ipcRenderer.removeListener('assets:changed', listener);
    },

    // ⇧⌘C — the canvas selection as file:line pointers, for an AI chat.
    copySelection: invoke('selection:copy'),

    // CMS (JSON data under src/)
    listCms: invoke('cms:list'),
    readCms: invoke('cms:read'),
    writeCms: invoke('cms:write'),
    createCms: invoke('cms:create'),
    deleteCms: invoke('cms:delete'),
    cmsUsage: invoke('cms:usage'),
    resolveImport: invoke('project:resolveImport'),
    cmsMeta: invoke('cms:meta'),
    contentConfig: invoke('content:config'),
    // Variables (CSS custom properties)
    ...cssVariables,
    onCssChanged: (cb: () => void) => {
      const listener = () => cb();
      ipcRenderer.on('css:changed', listener);
      return () => ipcRenderer.removeListener('css:changed', listener);
    },

    // Design System (design-token settings)
    designSystemRead: invoke('design-system:read'),
    designSystemWrite: invoke('design-system:write'),
    designSystemRemove: invoke('design-system:remove'),
    designSystemEntitled: invoke('design-system:entitled'),

    layerUpgradePlan: relay('layer-upgrade:plan'),
    layerUpgradeApply: relay('layer-upgrade:apply'),
    layerUpgradeRestore: relay('layer-upgrade:restore'),
    layerUpgradeDecline: invoke('layer-upgrade:decline'),

    // Breakpoints (canvas + style panel width bands)
    breakpointsRead: invoke('breakpoints:read'),
    breakpointsWrite: invoke('breakpoints:write'),
    breakpointsRemove: invoke('breakpoints:remove'),
    breakpointsListModelFiles: invoke('breakpoints:listModelFiles'),

    // Column guides
    columnGuidesRead: invoke('column-guides:read'),
    columnGuidesWrite: invoke('column-guides:write'),

    // WordPress headless connector
    wordpressInit: invoke('wp:init'),
    wordpressReadSources: invoke('wp:readSources'),
    wordpressTest: invoke('wordpress:test'),
    wordpressSave: invoke('wordpress:save'),
    wordpressDisable: invoke('wordpress:disable'),
    wordpressEnable: invoke('wordpress:enable'),
    wordpressRemove: invoke('wordpress:remove'),
    wordpressSync: invoke('wordpress:sync'),
    wordpressCollections: invoke('wordpress:collections'),
    wordpressScaffoldProject: invoke('wordpress:scaffoldProject'),
    wordpressInferSchema: invoke('wordpress:inferSchema'),
    wordpressSaveSchema: invoke('wordpress:saveSchema'),
    onWpChanged: (cb: () => void) => {
      const listener = () => cb();
      ipcRenderer.on('wp:changed', listener);
      return () => ipcRenderer.removeListener('wp:changed', listener);
    },

    contentCollections: invoke('content:collections'),
    contentEntries: invoke('content:entries'),
    writeContentEntry: invoke('content:writeEntry'),
    validateContentEntry: invoke('content:validate'),
    contentTargets: invoke('content:targets'),
    contentRenamePlan: invoke('content:renamePlan'),
    renameContentEntry: invoke('content:rename'),
    createContentEntry: invoke('content:createEntry'),
    deleteContentEntry: invoke('content:deleteEntry'),
    setCmsMeta: invoke('cms:setMeta'),
    onCmsChanged: (cb: () => void) => {
      const listener = () => cb();
      ipcRenderer.on('cms:changed', listener);
      return () => ipcRenderer.removeListener('cms:changed', listener);
    },

    // Recent projects
    listRecents: invoke('recents:list'),
    addRecent: invoke('recents:add'),
    removeRecent: invoke('recents:remove'),
    refreshThumb: invoke('recents:refreshThumb'),
    onThumbUpdated: (cb: (payload: unknown) => void) => {
      const listener = (_e: unknown, payload: unknown) => cb(payload);
      ipcRenderer.on('recents:thumb', listener);
      return () => ipcRenderer.removeListener('recents:thumb', listener);
    },

    // Template codec — sync for the code dock HTML pane (#103).
    serializeNodes: (nodes: unknown[]): string => {
      const res = ipcRenderer.sendSync('template:serializeNodes', nodes);
      if (!res?.ok) throw new Error(res?.error || 'serializeNodes failed');
      return res.value;
    },
    parseTemplate: (source: string): { nodes: unknown[]; clean: boolean; trailingBlank?: number } => {
      const res = ipcRenderer.sendSync('template:parseTemplate', source);
      if (!res?.ok) throw new Error(res?.error || 'parseTemplate failed');
      return res.value;
    },

    // Pages
    ...pages,
    createComponent: invoke('component:create'),
    componentUsage: invoke('component:usage'),
    readComponentProperties: invoke('component:properties'),
    editComponentProperties: invoke('component:editProperties'),
    renameComponentProperty: invoke('component:renameProperty'),
    injectedRoutes: invoke('project:injectedRoutes'),
    sampleEntry: invoke('content:sampleEntry'),

    // Dev server
    startDevServer: invoke('dev:start'),
    stopDevServer: invoke('dev:stop'),
    diagnoseDev: invoke('dev:diagnose'),
    probeDevPage: invoke('dev:probe'),

    // Style panel targets
    listStyleFiles: invoke('style:listFiles'),
    listAstroStyleFiles: invoke('style:listAstroStyles'),
    readStyleFile: invoke('style:readFile'),
    writeStyleFile: (payload: StyleWriteRequest): Promise<StyleWriteResult> =>
      ipcRenderer.invoke('style:writeFile', payload),

    // Git
    gitInfo: invoke('git:info'),
    ghStatus: invoke('git:ghStatus'),
    gitInit: invoke('git:init'),
    gitCheckout: invoke('git:checkout'),
    previewAtCommit: invoke('preview:atCommit'),
    previewStop: invoke('preview:stop'),
    gitLog: invoke('git:log'),
    gitCommitFiles: invoke('git:commitFiles'),
    gitAllFiles: invoke('git:allFiles'),
    gitStatus: invoke('git:status'),
    gitFileAt: invoke('git:fileAt'),
    gitWorktrees: invoke('git:worktrees'),
    gitPark: invoke('git:park'),
    gitUnpark: invoke('git:unpark'),
    gitMerge: invoke('git:merge'),
    gitResolveMerge: invoke('git:resolveMerge'),
    gitDeleteBranch: invoke('git:deleteBranch'),
    gitCommit: invoke('git:commit'),
    gitRestoreFile: invoke('git:restoreFile'),
    gitRestoreProject: invoke('git:restoreProject'),
    gitPush: invoke('git:push'),
    gitPublish: invoke('git:publish'),

    openExternal: invoke('shell:openExternal'),

    // Dev only: the project to reopen after a "Reload All Code" relaunch.
    pendingProject: invoke('project:pending'),
    closeProject: invoke('project:close'),

    // Terminal (node-pty). Keystrokes and render acks are `send`, not `invoke`:
    // they're high-frequency and one-way, so they shouldn't pay for a round trip.
    startTerminal: invoke('terminal:start'),
    resizeTerminal: invoke('terminal:resize'),
    closeTerminal: invoke('terminal:close'),
    terminalInput: (id: unknown, data: unknown) => ipcRenderer.send('terminal:input', { id, data }),
    terminalAck: (id: unknown, count: unknown) => ipcRenderer.send('terminal:ack', { id, count }),
    terminalClipboardImage: (bytes: unknown, mime: string) =>
      ipcRenderer.invoke('terminal:clipboardImage', { bytes, mime }),
    onTerminalData: (cb: (data: unknown) => void) => {
      const listener = (_e: unknown, data: unknown) => cb(data);
      ipcRenderer.on('terminal:data', listener);
      return () => ipcRenderer.removeListener('terminal:data', listener);
    },
    onTerminalExit: (cb: (data: unknown) => void) => {
      const listener = (_e: unknown, data: unknown) => cb(data);
      ipcRenderer.on('terminal:exit', listener);
      return () => ipcRenderer.removeListener('terminal:exit', listener);
    },
    onTerminalProcess: (cb: (data: unknown) => void) => {
      const listener = (_e: unknown, data: unknown) => cb(data);
      ipcRenderer.on('terminal:process', listener);
      return () => ipcRenderer.removeListener('terminal:process', listener);
    },

    // Events
    onPageMaybeChanged: (cb: (data?: unknown) => void) => {
      const listener = (_e: unknown, data: unknown) => cb(data);
      ipcRenderer.on('page:maybe-changed', listener);
      return () => ipcRenderer.removeListener('page:maybe-changed', listener);
    },
    onDevLog: (cb: (data: unknown) => void) => {
      const listener = (_e: unknown, data: unknown) => cb(data);
      ipcRenderer.on('dev:log', listener);
      return () => ipcRenderer.removeListener('dev:log', listener);
    },
    onDevExit: (cb: (data: unknown) => void) => {
      const listener = (_e: unknown, data: unknown) => cb(data);
      ipcRenderer.on('dev:exit', listener);
      return () => ipcRenderer.removeListener('dev:exit', listener);
    },
    onProgress: (cb: (data: unknown) => void) => {
      const listener = (_e: unknown, data: unknown) => cb(data);
      ipcRenderer.on('progress', listener);
      return () => ipcRenderer.removeListener('progress', listener);
    },
    // Live output from `npm create astro@latest`, shown in the new-project wizard.
    onCreateLog: (cb: (chunk: unknown) => void) => {
      const listener = (_e: unknown, chunk: unknown) => cb(chunk);
      ipcRenderer.on('create:log', listener);
      return () => ipcRenderer.removeListener('create:log', listener);
    },
    onFsChanged: (cb: (data: unknown) => void) => {
      const listener = (_e: unknown, data: unknown) => cb(data);
      ipcRenderer.on('fs:changed', listener);
      return () => ipcRenderer.removeListener('fs:changed', listener);
    },

    // App preferences — read once on load; the menu pushes changes as they happen.
    settings: invoke('settings:get'),

    // Application menu events (macOS menu accelerators never reach the DOM)
    onMenu: (channel: string, cb: (data?: unknown) => void) => {
      // The payload is forwarded: a checkbox item sends its new state, and the
      // items that send nothing simply call back with undefined as before.
      const listener = (_e: unknown, data: unknown) => cb(data);
      ipcRenderer.on(`menu:${channel}`, listener);
      return () => ipcRenderer.removeListener(`menu:${channel}`, listener);
    },
    nativeCopy: invoke('native:copy'),
    nativePaste: invoke('native:paste'),
    nativeUndo: invoke('native:undo'),
    nativeRedo: invoke('native:redo'),
  });
}
