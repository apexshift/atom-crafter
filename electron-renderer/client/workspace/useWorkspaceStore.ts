// consumer: workspace state — panel views, dev-server lifecycle, CMS panel, dock/preview mode.
import { create } from 'zustand';
import {
  localDockHeightStore,
  readDockHeight,
  writeDockHeight,
} from '../../app/bottomDockHeight.ts';
import { stripAnsi } from '../../app/cleanError.ts';
import type { Toast as PageToast } from '../../../engine/page/pageModel.js';
import {
  requestAsset,
  type AssetMediaKind,
  type AssetPickRequest,
} from '../../features/assets/assetPick.ts';
import {
  assetRelCandidates,
  assetValueFor,
  isExternalAsset,
  relativeAssetPath,
} from '../../features/assets/assetPath.ts';
import { STRUCTURE_TAB } from '../../primitives/ui/managerViewIds.ts';
import type { CssLayersMarker } from '../../../shared/cascadeLayers.ts';
import type { StructureInsertAnchor, StructureInsertWhere } from '../../../engine/page/structureInsert.ts';

export type { AssetMediaKind };
export { requestAsset, assetRelCandidates, assetValueFor, isExternalAsset, relativeAssetPath };

// ---------------------------------------------------------------------------
// Panel types (previously in src/store/panels.ts)
// ---------------------------------------------------------------------------

export type ViewName = string;
export type PanelName = 'manager' | 'inspector';

export interface PanelEntry {
  view: ViewName | null;
}

export type PanelSlices = Record<PanelName, PanelEntry>;

export const PANEL_SIDE: Record<PanelName, 'left' | 'right'> = {
  manager: 'left',
  inspector: 'right',
};

export function selectPanelView(panel: PanelName) {
  return (s: PanelSlices) => s[panel].view;
}

// ---------------------------------------------------------------------------
// Dev-server types
// ---------------------------------------------------------------------------

export type DevStatus = 'off' | 'starting' | 'on';

export type DevDiag = {
  kind?: string;
  nodePath?: string;
  nodeVersion?: string;
  [key: string]: unknown;
};

// ---------------------------------------------------------------------------
// Workspace UI types
// ---------------------------------------------------------------------------

export type CodeWin = {
  kind: 'file';
  rel: string;
  title: string;
  language: string;
  area?: string;
  revealLine?: number;
  /** Edits buffer until committed instead of streaming to disk. */
  staged?: boolean;
  /** How a staged buffer commits: a stylesheet, an .astro page, or a src file. */
  writeMode?: 'style' | 'page' | 'src';
  absPath?: string;
  baseDigest?: string | null;
};

export type WpCollectionMeta = {
  name: string;
  label: string;
  sourceId: string;
  restBase: string;
};

export type VarsGroup = { file: string; index: number };

// Re-export so consumers can import from one place.
export type { PageToast, AssetPickRequest };

export type StructureInsertLock = {
  anchor: StructureInsertAnchor;
  where: StructureInsertWhere;
};

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

const _dockHeightStore = localDockHeightStore();

export interface WorkspaceStore extends PanelSlices {
  // Panel actions
  toggleView: (panel: PanelName, view: ViewName) => void;
  setView: (panel: PanelName, view: ViewName | null) => void;
  designSystemEntitled: boolean;
  setDesignSystemEntitled: (entitled: boolean) => void;

  // Dev-server state
  devUrl: string | null;
  trailingSlash: string;
  devStatus: DevStatus;
  devLog: string;
  devDiag: DevDiag | null;
  setDevUrl: (url: string | null) => void;
  setTrailingSlash: (s: string) => void;
  setDevStatus: (s: DevStatus) => void;
  setDevLog: (log: string) => void;
  appendDevLog: (chunk: string) => void;
  setDevDiag: (diag: DevDiag | null) => void;

  // CMS panel state
  cmsRel: string | null;
  contentName: string | null;
  cmsTick: number;
  cmsSettings: boolean;
  setCmsRel: (rel: string | null) => void;
  setContentName: (name: string | null) => void;
  bumpCmsTick: () => void;
  setCmsSettings: (open: boolean) => void;

  // Preview / dock
  inPreview: boolean;
  /** Canvas Interaction: the previewed page receives the pointer. Session only. */
  interaction: boolean;
  previewSrc: string | null;
  dockHeight: number;
  setInPreview: (v: boolean) => void;
  setInteraction: (on: boolean) => void;
  setPreviewSrc: (src: string | null) => void;
  setDockHeight: (height: number) => void;

  // Busy overlay
  busy: string | null;
  setBusy: (msg: string | null) => void;

  // Toast
  toast: PageToast | null;
  setToast: (t: PageToast | null) => void;

  // Code dock (mutually exclusive with terminal)
  codeOpen: boolean;
  codeFullscreen: boolean;
  codeWin: CodeWin | null;
  codeWinBuffer: string | null;
  fileText: string;
  openCode: () => void;
  closeCode: () => void;
  toggleCodeFullscreen: () => void;
  setCodeWin: (win: CodeWin | null) => void;
  setCodeWinBuffer: (buf: string | null) => void;
  setFileText: (text: string) => void;

  // Terminal dock (mutually exclusive with code)
  termOpen: boolean;
  openTerminal: () => void;
  closeTerminal: () => void;

  // Insert palette
  insertOpen: boolean;
  insertLock: StructureInsertLock | null;
  setInsertOpen: (open: boolean) => void;
  setInsertLock: (lock: StructureInsertLock | null) => void;

  // Keyboard panels
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;

  // URL bar
  urlDraft: string | null;
  setUrlDraft: (draft: string | null) => void;

  // Create-component dialog trigger
  createRequest: number;
  bumpCreateRequest: () => void;

  // Asset picker
  assetPick: AssetPickRequest | null;
  setAssetPick: (req: AssetPickRequest | null) => void;

  // WordPress collection metadata
  wpCollectionMeta: WpCollectionMeta | null;
  setWpCollectionMeta: (meta: WpCollectionMeta | null) => void;

  // Variables panel group
  varsGroup: VarsGroup | null;
  setVarsGroup: (group: VarsGroup | null) => void;

  cssLayers: CssLayersMarker | null;
  cssLayersLoaded: boolean;
  layerBannerDismissed: boolean;
  layerUpgradeOpen: boolean;
  projectSettingsOpen: boolean;
  setCssLayers: (cssLayers: CssLayersMarker | null) => void;
  dismissLayerBanner: () => void;
  setLayerUpgradeOpen: (open: boolean) => void;
  setProjectSettingsOpen: (open: boolean) => void;
  resetLayerUpgrade: () => void;
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  // Panel state
  manager: { view: STRUCTURE_TAB },
  inspector: { view: 'style' },
  designSystemEntitled: false,
  setDesignSystemEntitled: (entitled) => set({ designSystemEntitled: entitled }),
  toggleView(panel, view) {
    const current = get()[panel].view;
    set((state) => ({ [panel]: { ...state[panel], view: current === view ? null : view } }));
  },
  setView(panel, view) {
    set((state) => ({ [panel]: { ...state[panel], view } }));
  },

  // Dev-server
  devUrl: null,
  trailingSlash: 'ignore',
  devStatus: 'off',
  devLog: '',
  devDiag: null,
  setDevUrl: (url) => set({ devUrl: url }),
  setTrailingSlash: (s) => set({ trailingSlash: s }),
  setDevStatus: (s) => set({ devStatus: s }),
  setDevLog: (log) => set({ devLog: log }),
  appendDevLog: (chunk) => {
    const { devLog } = get();
    set({ devLog: stripAnsi(devLog + chunk).slice(-4000) });
  },
  setDevDiag: (diag) => set({ devDiag: diag }),

  // CMS
  cmsRel: null,
  contentName: null,
  cmsTick: 0,
  cmsSettings: false,
  setCmsRel: (rel) => set({ cmsRel: rel }),
  setContentName: (name) => set({ contentName: name }),
  bumpCmsTick: () => set((s) => ({ cmsTick: s.cmsTick + 1 })),
  setCmsSettings: (open) => set({ cmsSettings: open }),

  // Preview / dock
  inPreview: false,
  interaction: false,
  previewSrc: null,
  dockHeight: readDockHeight(_dockHeightStore),
  setInPreview: (v) => set({ inPreview: v }),
  setInteraction: (on) => set({ interaction: on }),
  setPreviewSrc: (src) => set({ previewSrc: src }),
  setDockHeight: (height) => {
    set({ dockHeight: height });
    writeDockHeight(_dockHeightStore, height, window.innerHeight);
  },

  // Busy overlay
  busy: null,
  setBusy: (msg) => set({ busy: msg }),

  // Toast
  toast: null,
  setToast: (t) => set({ toast: t }),

  // Code dock
  codeOpen: false,
  codeFullscreen: false,
  codeWin: null,
  codeWinBuffer: null,
  fileText: '',
  openCode: () => set({ codeOpen: true, termOpen: false }),
  closeCode: () => set({ codeOpen: false, codeFullscreen: false }),
  toggleCodeFullscreen: () => set((s) => ({ codeFullscreen: s.codeOpen ? !s.codeFullscreen : s.codeFullscreen })),
  setCodeWin: (win) => set({ codeWin: win }),
  setCodeWinBuffer: (buf) => set({ codeWinBuffer: buf }),
  setFileText: (text) => set({ fileText: text }),

  // Terminal dock
  termOpen: false,
  openTerminal: () => set({ termOpen: true, codeOpen: false }),
  closeTerminal: () => set({ termOpen: false }),

  // Insert palette
  insertOpen: false,
  insertLock: null,
  setInsertOpen: (open) => set(open ? { insertOpen: true } : { insertOpen: false, insertLock: null }),
  setInsertLock: (lock) => set({ insertLock: lock }),

  // Keyboard panels
  shortcutsOpen: false,
  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
  commandPaletteOpen: false,
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),

  // URL bar
  urlDraft: null,
  setUrlDraft: (draft) => set({ urlDraft: draft }),

  // Create-component dialog trigger
  createRequest: 0,
  bumpCreateRequest: () => set((s) => ({ createRequest: s.createRequest + 1 })),

  // Asset picker
  assetPick: null,
  setAssetPick: (req) => set({ assetPick: req }),

  // WordPress collection metadata
  wpCollectionMeta: null,
  setWpCollectionMeta: (meta) => set({ wpCollectionMeta: meta }),

  // Variables panel group
  varsGroup: null,
  setVarsGroup: (group) => set({ varsGroup: group }),

  cssLayers: null,
  cssLayersLoaded: false,
  layerBannerDismissed: false,
  layerUpgradeOpen: false,
  projectSettingsOpen: false,
  setCssLayers: (cssLayers) => set({ cssLayers, cssLayersLoaded: true }),
  dismissLayerBanner: () => set({ layerBannerDismissed: true }),
  setLayerUpgradeOpen: (open) => set({ layerUpgradeOpen: open }),
  setProjectSettingsOpen: (open) => set({ projectSettingsOpen: open }),
  resetLayerUpgrade: () =>
    set({
      cssLayers: null,
      cssLayersLoaded: false,
      layerBannerDismissed: false,
      layerUpgradeOpen: false,
      projectSettingsOpen: false,
    }),
}));

// Compositor render selectors (#692). Each returns a primitive or the store's
// own reference so Zustand's default === does not false-fire.
// `selectManager` is the field; `selectPanelView('manager')` is the view primitive
// the compositor already uses as `leftTab`.
export const selectManager = (s: WorkspaceStore) => s.manager;
export const selectDevUrl = (s: WorkspaceStore) => s.devUrl;
export const selectTrailingSlash = (s: WorkspaceStore) => s.trailingSlash;
export const selectDevStatus = (s: WorkspaceStore) => s.devStatus;
export const selectDevLog = (s: WorkspaceStore) => s.devLog;
export const selectDevDiag = (s: WorkspaceStore) => s.devDiag;
export const selectCmsRel = (s: WorkspaceStore) => s.cmsRel;
export const selectContentName = (s: WorkspaceStore) => s.contentName;
export const selectCmsTick = (s: WorkspaceStore) => s.cmsTick;
export const selectCmsSettings = (s: WorkspaceStore) => s.cmsSettings;
export const selectInPreview = (s: WorkspaceStore) => s.inPreview;
export const selectPreviewSrc = (s: WorkspaceStore) => s.previewSrc;
export const selectDockHeight = (s: WorkspaceStore) => s.dockHeight;
export const selectBusy = (s: WorkspaceStore) => s.busy;
export const selectToast = (s: WorkspaceStore) => s.toast;
export const selectCodeOpen = (s: WorkspaceStore) => s.codeOpen;
export const selectCodeFullscreen = (s: WorkspaceStore) => s.codeFullscreen;
export const selectCodeWin = (s: WorkspaceStore) => s.codeWin;
export const selectCodeWinBuffer = (s: WorkspaceStore) => s.codeWinBuffer;
export const selectFileText = (s: WorkspaceStore) => s.fileText;
export const selectTermOpen = (s: WorkspaceStore) => s.termOpen;
export const selectInsertOpen = (s: WorkspaceStore) => s.insertOpen;
export const selectInsertLock = (s: WorkspaceStore) => s.insertLock;
export const selectShortcutsOpen = (s: WorkspaceStore) => s.shortcutsOpen;
export const selectCommandPaletteOpen = (s: WorkspaceStore) => s.commandPaletteOpen;
export const selectUrlDraft = (s: WorkspaceStore) => s.urlDraft;
export const selectCreateRequest = (s: WorkspaceStore) => s.createRequest;
export const selectAssetPick = (s: WorkspaceStore) => s.assetPick;
export const selectWpCollectionMeta = (s: WorkspaceStore) => s.wpCollectionMeta;
export const selectVarsGroup = (s: WorkspaceStore) => s.varsGroup;
