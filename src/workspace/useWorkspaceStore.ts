// consumer: workspace state — panel views, dev-server lifecycle, CMS panel, dock/preview mode.
import { create } from 'zustand';
import {
  localDockHeightStore,
  readDockHeight,
  writeDockHeight,
} from '../shell/bottomDockHeight.ts';
import { stripAnsi } from '../shell/cleanError.ts';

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
// Store
// ---------------------------------------------------------------------------

const _dockHeightStore = localDockHeightStore();

interface WorkspaceStore extends PanelSlices {
  // Panel actions
  toggleView: (panel: PanelName, view: ViewName) => void;
  setView: (panel: PanelName, view: ViewName | null) => void;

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
  previewSrc: string | null;
  dockHeight: number;
  setInPreview: (v: boolean) => void;
  setPreviewSrc: (src: string | null) => void;
  setDockHeight: (height: number) => void;
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  // Panel state
  manager: { view: 'navigator' },
  inspector: { view: 'style' },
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
  previewSrc: null,
  dockHeight: readDockHeight(_dockHeightStore),
  setInPreview: (v) => set({ inPreview: v }),
  setPreviewSrc: (src) => set({ previewSrc: src }),
  setDockHeight: (height) => {
    set({ dockHeight: height });
    writeDockHeight(_dockHeightStore, height, window.innerHeight);
  },
}));
