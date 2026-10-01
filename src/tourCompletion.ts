const STORAGE_KEY = 'atomcrafter.tours.completed';

export type TourCompletionStore = {
  markComplete: (id: string) => void;
  hasCompleted: (id: string) => boolean;
  resetAll: () => void;
};

/** localStorage-backed store; swallows private-mode / quota failures. */
export function localTourCompletionStore(): TourCompletionStore {
  function load(): Set<string> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return new Set();
      return new Set(parsed.filter((v): v is string => typeof v === 'string'));
    } catch {
      return new Set();
    }
  }

  function save(ids: Set<string>): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
    } catch {
      /* private mode / quota — completion state won't persist */
    }
  }

  return {
    markComplete(id) {
      const ids = load();
      ids.add(id);
      save(ids);
    },
    hasCompleted(id) {
      return load().has(id);
    },
    resetAll() {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* swallow */
      }
    },
  };
}
