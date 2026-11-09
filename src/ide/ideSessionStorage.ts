// consumer: IDE session state localStorage adapter (#592). Paths + chrome only — never dirty text.

import type { IdeSessionState } from './ideModeController.ts';

const KEY_PREFIX = 'atomcrafter.ide.session:';

export function sessionKeyForProject(projectPath: string): string {
  return `${KEY_PREFIX}${projectPath}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSessionState(value: unknown): value is IdeSessionState {
  if (!isRecord(value)) return false;
  if (!Array.isArray(value.tabs) || !value.tabs.every((t) => typeof t === 'string')) {
    return false;
  }
  if (value.active != null && typeof value.active !== 'string') return false;
  if (value.showAllFiles != null && typeof value.showAllFiles !== 'boolean') return false;
  if (value.panelOpen != null && typeof value.panelOpen !== 'boolean') return false;
  if (value.panelHeight != null && typeof value.panelHeight !== 'number') return false;
  return true;
}

export type IdeSessionStore = {
  readSession: () => IdeSessionState | null;
  writeSession: (state: IdeSessionState) => void;
};

/** Per-project localStorage session; swallows private-mode / quota failures. */
export function localIdeSessionStore(projectPath: string): IdeSessionStore {
  const key = sessionKeyForProject(projectPath);
  return {
    readSession: () => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const parsed: unknown = JSON.parse(raw);
        return isSessionState(parsed) ? parsed : null;
      } catch {
        return null;
      }
    },
    writeSession: (state) => {
      try {
        // Never persist buffer text — state is paths only.
        const safe: IdeSessionState = {
          tabs: [...state.tabs],
          active: state.active,
        };
        if (state.showAllFiles === true) safe.showAllFiles = true;
        if (state.panelOpen === true) safe.panelOpen = true;
        if (typeof state.panelHeight === 'number') safe.panelHeight = state.panelHeight;
        localStorage.setItem(key, JSON.stringify(safe));
      } catch {
        /* private mode / quota — session just won't persist */
      }
    },
  };
}
