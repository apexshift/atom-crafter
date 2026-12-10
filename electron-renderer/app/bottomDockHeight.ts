// Shared last height for the bottom terminal / code dock slot (#101).

export const MIN_DOCK_HEIGHT = 120;
export const DEFAULT_DOCK_HEIGHT = 280;
/** Leave this much canvas above the dock however hard the handle is dragged. */
export const MIN_TOP_GAP = 180;

const STORAGE_KEY = 'atomcrafter.terminal.height';

export type DockHeightStore = {
  read: () => string | null;
  write: (value: string) => void;
};

export function clampDockHeight(height: number, windowHeight: number): number {
  const max = Math.max(MIN_DOCK_HEIGHT, windowHeight - MIN_TOP_GAP);
  return Math.min(max, Math.max(MIN_DOCK_HEIGHT, height));
}

export function readDockHeight(store: DockHeightStore): number {
  const raw = store.read();
  const n = parseInt(raw ?? '', 10);
  return Number.isFinite(n) && n >= MIN_DOCK_HEIGHT ? n : DEFAULT_DOCK_HEIGHT;
}

export function writeDockHeight(store: DockHeightStore, height: number, windowHeight = 1200): void {
  store.write(String(clampDockHeight(height, windowHeight)));
}

/** localStorage-backed store; swallows private-mode / quota failures. */
export function localDockHeightStore(): DockHeightStore {
  return {
    read: () => {
      try {
        return localStorage.getItem(STORAGE_KEY);
      } catch {
        return null;
      }
    },
    write: (value) => {
      try {
        localStorage.setItem(STORAGE_KEY, value);
      } catch {
        /* private mode / quota — height just won't persist */
      }
    },
  };
}
