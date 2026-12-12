// consumer: compositor (App) — IDE mode enter/save/close glue around the IDE mode controller (#702).
// compositor hook — IDE enter, save, and project-close (#702)
// dirty-leave confirm stays in the compositor (it needs the confirm host)
import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import { useSubscription } from '../../framework/index.ts';
import { ipc } from '../../platform/ipc.ts';
import { usePageStore, filePathOf } from '../../client/page/usePageStore.ts';
import { useWorkspaceStore } from '../../client/workspace/useWorkspaceStore.ts';
import {
  createIdeModeController,
  type EditorMode,
  type IdeModeController,
  type IdeSessionState,
} from './ideModeController.ts';
import { localIdeSessionStore } from './ideSessionStorage.ts';

export type UseIdeGlueResult = {
  ideController: IdeModeController;
  editorMode: EditorMode;
  ideMode: boolean;
  enterIdeMode: () => Promise<void>;
  saveIdeBuffer: () => Promise<void>;
  absToRel: (abs: string) => string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function useIdeGlue({
  flushSave,
  showToast,
  reloadFromDisk,
  releaseDockDraft,
  setDockDraft,
}: {
  flushSave: () => Promise<void>;
  showToast: (msg: string, kind?: string) => void;
  reloadFromDisk: () => Promise<void>;
  releaseDockDraft: (reason: 'ide', nextDocKey: null) => Promise<boolean>;
  setDockDraft: (next: null) => void;
}): UseIdeGlueResult {
  // Keep refs so the controller's injected deps always call the latest version
  // without needing to recreate the controller on every render.
  const flushVisualRef = useRef(flushSave);
  flushVisualRef.current = flushSave;
  const reloadFromDiskRef = useRef(reloadFromDisk);
  reloadFromDiskRef.current = reloadFromDisk;

  const absToRel = useCallback((abs: string): string => {
    const root = usePageStore.getState().project?.path ?? null;
    if (!root) throw new Error('No project open.');
    const prefix = root.endsWith('/') ? root : `${root}/`;
    if (!abs.startsWith(prefix) && abs !== root) {
      throw new Error('Path is outside the project.');
    }
    return abs === root ? '' : abs.slice(prefix.length);
  }, []);

  const ideController = useMemo(
    () =>
      createIdeModeController({
        flushVisual: () => flushVisualRef.current(),
        reloadPageModel: () => reloadFromDiskRef.current(),
        readFile: async (absPath) => {
          const rel = absToRel(absPath);
          const r = await ipc.src.readText({ rel });
          if (!r.ok || !isRecord(r.value) || typeof r.value['text'] !== 'string') {
            throw new Error(
              r.ok
                ? `Couldn't read ${rel}`
                : r.error.message || `Couldn't read ${rel}`,
            );
          }
          return r.value['text'];
        },
        writeFile: async (absPath, text) => {
          const rel = absToRel(absPath);
          const r = await ipc.src.writeText({ rel, text });
          if (!r.ok) {
            throw new Error(r.error.message || `Couldn't write ${rel}`);
          }
        },
        mkdir: async (absPath) => {
          const rel = absToRel(absPath);
          const r = await ipc.src.mkdir({ rel });
          if (!r.ok) {
            throw new Error(r.error.message || `Couldn't create ${rel}`);
          }
        },
        rename: async (fromAbs, toAbs) => {
          const fromRel = absToRel(fromAbs);
          const toRel = absToRel(toAbs);
          const r = await ipc.src.rename({ fromRel, toRel });
          if (!r.ok) {
            throw new Error(r.error.message || `Couldn't rename ${fromRel}`);
          }
        },
        remove: async (absPath) => {
          const rel = absToRel(absPath);
          const r = await ipc.src.remove({ rel });
          if (!r.ok) {
            throw new Error(r.error.message || `Couldn't delete ${rel}`);
          }
        },
        readSession: () => {
          const root = usePageStore.getState().project?.path ?? null;
          if (!root) return null;
          return localIdeSessionStore(root).readSession();
        },
        writeSession: (state: IdeSessionState) => {
          const root = usePageStore.getState().project?.path ?? null;
          if (!root) return;
          localIdeSessionStore(root).writeSession(state);
        },
      }),
    [absToRel],
  );

  const editorMode = useSyncExternalStore(
    ideController.subscribe,
    ideController.getMode,
    ideController.getMode,
  );
  const ideMode = editorMode === 'ide';

  const enterIdeMode = useCallback(async () => {
    const ok = await releaseDockDraft('ide', null);
    if (!ok) return;
    const seedPath = filePathOf(usePageStore.getState().currentPage);
    const result = await ideController.enterIde({ seedPath });
    if (!result.ok) {
      showToast(result.error || "Couldn't enter IDE mode", 'error');
      return;
    }
    useWorkspaceStore.getState().closeCode();
    useWorkspaceStore.getState().closeTerminal();
  }, [ideController, releaseDockDraft, showToast]);

  const saveIdeBuffer = useCallback(async () => {
    if (ideController.getMode() !== 'ide') return;
    const result = await ideController.saveActive();
    if (!result.ok) {
      showToast(result.error || "Couldn't save file", 'error');
    }
  }, [ideController, showToast]);

  // Drop IDE mode when the project closes — no reload; there is nothing to show.
  useSubscription(
    () =>
      usePageStore.subscribe((next, prev) => {
        if (prev.project && !next.project) {
          ideController.resetToVisual();
          setDockDraft(null);
        }
      }),
    [ideController, setDockDraft],
  );

  return { ideController, editorMode, ideMode, enterIdeMode, saveIdeBuffer, absToRel };
}
