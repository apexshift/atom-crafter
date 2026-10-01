import { create } from 'zustand';

type PanelName = 'manager' | 'inspector';

interface PanelEntry {
  view: string | null;
}

interface PanelStore {
  manager: PanelEntry;
  inspector: PanelEntry;
  toggleView: (panel: PanelName, view: string) => void;
}

export const usePanelStore = create<PanelStore>((set, get) => ({
  manager: { view: null },
  inspector: { view: null },
  toggleView(panel, view) {
    const current = get()[panel].view;
    set({ [panel]: { view: current === view ? null : view } });
  },
}));
