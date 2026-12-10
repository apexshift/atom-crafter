// consumer: editor session — app-wide keyboard shortcuts and menu bridges (#706)
//
// Every listener here dispatches through the shortcut matcher, so the
// registry stays the one place a binding is defined. Undo/redo and the
// selection commands live in useUndoShortcuts; this hook owns the chrome:
// IDE mode, docks, overlays, preview, and drill-out.

import { MSG } from '../../shared/canvasProtocol.ts';
import { useEffect, type RefObject } from "react";
import { ipc } from "../platform/ipc";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import { useSelectionStore } from "../client/selection/useSelectionStore.ts";
import { usePageStore } from "../client/page/usePageStore";
import { useCanvasStore } from "../client/canvas/useCanvasStore";
import { useGitStore } from "../client/git/useGitStore.ts";
import { MODAL_SELECTOR, matchEvent, commandIsActive, type AppMode } from "./shortcuts/matcher";
import { getDockDraft, saveDockDraft } from "../features/code/dockDraft.ts";
import { setSoundEnabled } from "../primitives/ui/sound.js";
import type { IdeModeController } from "../features/ide/ideModeController.ts";

export type EditorShortcutsDeps = {
  appModeRef: RefObject<AppMode>;
  pageStateRef: RefObject<{ pageState: { editable?: boolean } | null }>;
  ideController: Pick<IdeModeController, "getMode" | "getPanelOpen" | "setPanelOpen">;
  toggleIdeMode: () => Promise<void>;
  saveIdeBuffer: () => Promise<void>;
  enterPreview: () => void;
  exitPreview: () => void;
  exitCommitPreview: () => void;
  /** Live dev-server URL of the current page; the compositor keeps it current. */
  liveUrlRef: RefObject<string | null>;
  closeComponent: () => Promise<void>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

/** Toggle an overlay unless some other modal is already up. */
function toggleOverlay(open: boolean, set: (v: boolean) => void) {
  if (open) set(false);
  else if (!document.querySelector(MODAL_SELECTOR)) set(true);
}

export function useEditorShortcuts({
  appModeRef,
  pageStateRef,
  ideController,
  toggleIdeMode,
  saveIdeBuffer,
  enterPreview,
  exitPreview,
  exitCommitPreview,
  liveUrlRef,
  closeComponent,
}: EditorShortcutsDeps): void {
  const previewRef = useGitStore((s) => s.previewRef);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!usePageStore.getState().project) return;
      const id = matchEvent(e, appModeRef.current);
      if (id === "toggleIdeMode") {
        e.preventDefault();
        e.stopPropagation();
        void toggleIdeMode();
        return;
      }
      if (id === "saveIdeBuffer") {
        if (ideController.getMode() === "ide") {
          e.preventDefault();
          e.stopPropagation();
          void saveIdeBuffer();
          return;
        }
        if (getDockDraft()) {
          e.preventDefault();
          e.stopPropagation();
          void saveDockDraft();
        }
        return;
      }
      if (id === "toggleProblemsPanel") {
        if (ideController.getMode() !== "ide") return;
        e.preventDefault();
        e.stopPropagation();
        ideController.setPanelOpen(!ideController.getPanelOpen());
      }
    };
    // global-shortcut: toggleIdeMode (⌘\) + saveIdeBuffer (⌘S) + toggleProblemsPanel (⌘⇧M) — capture so Monaco cannot swallow them alone.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [toggleIdeMode, saveIdeBuffer, ideController]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = matchEvent(e, appModeRef.current);
      if (id === "toggleCodeFullscreen") {
        e.preventDefault();
        useWorkspaceStore.getState().toggleCodeFullscreen();
      } else if (id === "toggleCodeDock") {
        e.preventDefault();
        const { codeOpen: open, openCode, closeCode } = useWorkspaceStore.getState();
        if (open) closeCode(); else openCode();
      } else if (id === "toggleTerminal") {
        e.preventDefault();
        const { termOpen: open, openTerminal, closeTerminal } = useWorkspaceStore.getState();
        if (open) closeTerminal(); else openTerminal();
      }
    };
    // global-shortcut: the dock commands — toggleTerminal, toggleCodeDock and
    // toggleCodeFullscreen. appModeRef is always current, so the effect
    // registers once and never needs to re-register on mode changes.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matchEvent(e, appModeRef.current) !== "showShortcuts") return;
      e.preventDefault();
      const { shortcutsOpen, setShortcutsOpen } = useWorkspaceStore.getState();
      toggleOverlay(shortcutsOpen, setShortcutsOpen);
    };
    // global-shortcut: showShortcuts (⌘/) — dispatches through the matcher;
    // showShortcuts declares no scope terms so it matches regardless of modal state.
    window.addEventListener("keydown", onKey);
    const offMenu = ipc.menu.on("showShortcuts", () => {
      const { shortcutsOpen, setShortcutsOpen } = useWorkspaceStore.getState();
      toggleOverlay(shortcutsOpen, setShortcutsOpen);
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      offMenu?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matchEvent(e, appModeRef.current) !== "commandPalette") return;
      e.preventDefault();
      const { commandPaletteOpen, setCommandPaletteOpen } = useWorkspaceStore.getState();
      toggleOverlay(commandPaletteOpen, setCommandPaletteOpen);
    };
    window.addEventListener("keydown", onKey); // global-shortcut: commandPalette (⌘K).
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Sound: read the setting once, then follow the menu toggle.
  useEffect(() => {
    let live = true;
    ipc.settings.get().then((r: { ok: boolean; value?: unknown }) => {
      const sound = r.ok && isRecord(r.value) ? r.value["sound"] : false;
      if (live) setSoundEnabled(!!sound);
    });
    const off = ipc.menu.on("sound", (on: unknown) => {
      setSoundEnabled(!!on);
    });
    return () => {
      live = false;
      off?.();
    };
  }, []);

  // Insert from the menu, and keys pressed with the canvas iframe focused.
  useEffect(() => {
    const openViaScope = () => {
      if (!pageStateRef.current?.pageState?.editable) return;
      if (!commandIsActive("insert", document.activeElement, appModeRef.current)) return;
      useWorkspaceStore.getState().setInsertOpen(true);
    };
    const offMenu = ipc.menu.on("insert", openViaScope);
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== MSG.keydown) return;
      const d = e.data;
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: d.key,
          code: d.code,
          metaKey: !!d.metaKey,
          ctrlKey: !!d.ctrlKey,
          altKey: !!d.altKey,
          shiftKey: !!d.shiftKey,
          bubbles: true,
          cancelable: true,
        }),
      );
    };
    window.addEventListener("message", onMsg);
    return () => {
      offMenu();
      window.removeEventListener("message", onMsg);
    };
  }, [pageStateRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matchEvent(e, appModeRef.current) !== "exitPreview") return;
      e.preventDefault();
      if (previewRef) exitCommitPreview();
      else exitPreview();
    };
    document.addEventListener("keydown", onKey); // global-shortcut: exitPreview.
    return () => document.removeEventListener("keydown", onKey);
  }, [exitPreview, exitCommitPreview, previewRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = matchEvent(e, appModeRef.current);
      if (id === "enterPreview") {
        e.preventDefault();
        enterPreview();
      } else if (id === "openInBrowser") {
        e.preventDefault();
        if (liveUrlRef.current) void ipc.shell.openExternal(liveUrlRef.current);
      } else if (id === "reloadPreview") {
        e.preventDefault();
        useCanvasStore.getState().setRefreshKey((k) => k + 1);
      } else if (id === "gitCommit") {
        e.preventDefault();
        useGitStore.getState().bumpCommitRequest();
      }
    };
    document.addEventListener("keydown", onKey); // global-shortcut: enterPreview, openInBrowser, reloadPreview, gitCommit.
    return () => document.removeEventListener("keydown", onKey);
  }, [enterPreview, liveUrlRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const findOpen = !!document.querySelector(".code-dock.on .cm-panel");
      if (findOpen) return;
      if (matchEvent(e, appModeRef.current) !== "exitCodeFullscreen") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      useWorkspaceStore.setState({ codeFullscreen: false });
    };
    document.addEventListener("keydown", onKey, true); // global-shortcut: exitCodeFullscreen.
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matchEvent(e, appModeRef.current) !== "backOutOfComponent") return;
      e.preventDefault();
      // Interaction is not an Escape binding. While it is on, this press only
      // turns it off, so the same key still steps back once it is off.
      if (useWorkspaceStore.getState().interaction) {
        useWorkspaceStore.getState().setInteraction(false);
        return;
      }
      void closeComponent();
    };
    document.addEventListener("keydown", onKey); // global-shortcut: backOutOfComponent.
    return () => document.removeEventListener("keydown", onKey);
  }, [closeComponent]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (matchEvent(e, appModeRef.current) !== "clearSelection") return;
      if (useSelectionStore.getState().selectedIds.length === 0) return;
      e.preventDefault();
      useSelectionStore.getState().setSelectedId(null);
    };
    document.addEventListener("keydown", onKey); // global-shortcut: clearSelection.
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}
