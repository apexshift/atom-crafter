import { create } from 'zustand';

export type ViewName = string;
export type PanelName = 'manager' | 'inspector';

export interface PanelEntry {
  view: ViewName | null;
}

export type PanelSlices = Record<PanelName, PanelEntry>;

interface PanelStore extends PanelSlices {
  toggleView: (panel: PanelName, view: ViewName) => void;
}

export const PANEL_SIDE: Record<PanelName, 'left' | 'right'> = {
  manager: 'left',
  inspector: 'right',
};

export function selectPanelView(panel: PanelName) {
  return (s: PanelSlices) => s[panel].view;
}

export const usePanelStore = create<PanelStore>((set, get) => ({
  manager: { view: null },
  inspector: { view: null },
  toggleView(panel, view) {
    const current = get()[panel].view;
    set((state) => ({ [panel]: { ...state[panel], view: current === view ? null : view } }));
  },
}));
