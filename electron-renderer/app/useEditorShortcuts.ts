// consumer: editor session — app-wide keyboard shortcuts and menu bridges (#706)
//
// Every listener here dispatches through the shortcut matcher, so the
// registry stays the one place a binding is defined. Undo/redo and the
// selection commands live in useUndoShortcuts; this hook owns the chrome:
// IDE mode, docks, overlays, preview, and drill-out.

import { MSG } from '../../shared/canvasProtocol.ts';
import { useRef, type RefObject } from "react";
import { useCanvasMessage, useDomListener, useSubscription } from "../framework";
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

  const keydown = (e: Event): KeyboardEvent | null => (e instanceof KeyboardEvent ? e : null);

  // global-shortcut: toggleIdeMode (⌘\) + saveIdeBuffer (⌘S) + toggleProblemsPanel (⌘⇧M) — capture so Monaco cannot swallow them alone.
  useDomListener(() => window, "keydown", (event) => {
    const e = keydown(event);
    if (!e || !usePageStore.getState().project) return;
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
  }, { capture: true });

  // global-shortcut: the dock commands — toggleTerminal, toggleCodeDock and toggleCodeFullscreen.
  useDomListener(() => window, "keydown", (event) => {
    const e = keydown(event);
    if (!e) return;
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
  });

  const toggleShortcuts = () => {
    const { shortcutsOpen, setShortcutsOpen } = useWorkspaceStore.getState();
    toggleOverlay(shortcutsOpen, setShortcutsOpen);
  };
  // global-shortcut: showShortcuts (⌘/) — dispatches through the matcher; it declares no scope terms so it matches regardless of modal state.
  useDomListener(() => window, "keydown", (event) => {
    const e = keydown(event);
    if (!e || matchEvent(e, appModeRef.current) !== "showShortcuts") return;
    e.preventDefault();
    toggleShortcuts();
  });
  useSubscription(() => ipc.menu.on("showShortcuts", toggleShortcuts), []);

  // global-shortcut: commandPalette (⌘K).
  useDomListener(() => window, "keydown", (event) => {
    const e = keydown(event);
    if (!e || matchEvent(e, appModeRef.current) !== "commandPalette") return;
    e.preventDefault();
    const { commandPaletteOpen, setCommandPaletteOpen } = useWorkspaceStore.getState();
    toggleOverlay(commandPaletteOpen, setCommandPaletteOpen);
  });

  useSubscription(() => {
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
      off();
    };
  }, []);

  useSubscription(() => ipc.menu.on("insert", () => {
    if (!pageStateRef.current?.pageState?.editable) return;
    if (!commandIsActive("insert", document.activeElement, appModeRef.current)) return;
    useWorkspaceStore.getState().setInsertOpen(true);
  }), [pageStateRef]);

  useCanvasMessage((e) => {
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
  });

  // global-shortcut: exitPreview.
  useDomListener(() => document, "keydown", (event) => {
    const e = keydown(event);
    if (!e || matchEvent(e, appModeRef.current) !== "exitPreview") return;
    e.preventDefault();
    if (previewRef) exitCommitPreview();
    else exitPreview();
  });

  // global-shortcut: enterPreview, openInBrowser, reloadPreview, gitCommit.
  useDomListener(() => document, "keydown", (event) => {
    const e = keydown(event);
    if (!e) return;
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
  });

  // global-shortcut: exitCodeFullscreen.
  useDomListener(() => document, "keydown", (event) => {
    const e = keydown(event);
    if (!e) return;
    const findOpen = !!document.querySelector(".code-dock.on .cm-panel");
    if (findOpen) return;
    if (matchEvent(e, appModeRef.current) !== "exitCodeFullscreen") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    useWorkspaceStore.setState({ codeFullscreen: false });
  }, { capture: true });

  const escapePress = useRef<{ event: KeyboardEvent; id: "clearSelection" | "backOutOfComponent" } | null>(null);
  // global-shortcut: clearSelection + backOutOfComponent — scope is read as the key arrives, before a popup closes on it.
  useDomListener(() => window, "keydown", (event) => {
    const e = keydown(event);
    const id = e ? matchEvent(e, appModeRef.current) : null;
    escapePress.current = e && (id === "clearSelection" || id === "backOutOfComponent") ? { event: e, id } : null;
  }, { capture: true });
  // global-shortcut: clearSelection + backOutOfComponent — act last, unless a popup marked the Escape handled by closing.
  useDomListener(() => window, "keydown", (event) => {
    const press = escapePress.current;
    if (!press || event !== press.event || press.event.defaultPrevented) return;
    escapePress.current = null;
    if (press.id === "backOutOfComponent") {
      press.event.preventDefault();
      if (useWorkspaceStore.getState().interaction) useWorkspaceStore.getState().setInteraction(false);
      else void closeComponent();
      return;
    }
    if (useSelectionStore.getState().selectedIds.length === 0) return;
    press.event.preventDefault();
    useSelectionStore.getState().setSelectedId(null);
  });
}
