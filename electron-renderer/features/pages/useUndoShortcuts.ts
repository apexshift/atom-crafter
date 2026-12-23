// consumer: undo/redo keyboard and IPC-menu shortcut effects, extracted from App.tsx.

import { useDomListener, useExternalSync, useSubscription } from '../../framework/index.ts';
import { ipc } from '../../platform/ipc';
import { matchEvent, type AppMode, isInTextField, isInStructure, register } from '../../app/shortcutHost.ts';
import { styleFieldOwnsAppUndo } from '../../app/pageStyleUndo.ts';
import { useWorkspaceStore } from '../../client/workspace/useWorkspaceStore.ts';
import { useSelectionStore } from '../../client/selection/useSelectionStore.ts';
import { STRUCTURE_TAB } from '../../primitives/ui/managerViewIds.ts';
import type { EditorPageState } from './usePageModel';
import type { CurrentPage } from '../../client/page/usePageStore';
import { hasProps } from '../../../engine/page/node.ts';
import { findNodeById } from '../../../engine/page/pageModelQueries.ts';
import type { StructureMoveDir } from '../../../engine/page/structureMove.ts';

export type UndoShortcutsDeps = {
  undo: () => void;
  redo: () => void;
  removeNodes: (ids: readonly string[]) => void;
  duplicateNode: (id: string) => void;
  copyNode: (id: string) => void;
  pasteNode: () => void;
  flushSave: () => Promise<void>;
  showToast: (msg: string, kind?: string) => void;
  pageStateRef: React.MutableRefObject<{ pageState: EditorPageState | null; currentPage: CurrentPage | null }>;
  selectedIdRef: React.MutableRefObject<string | null>;
  appModeRef: React.MutableRefObject<AppMode>;
  nodeClipboardRef: React.MutableRefObject<unknown>;
  cmsOpenRef: React.MutableRefObject<boolean>;
  selectionKeysRef: React.MutableRefObject<string[]>;
  projectRef: React.MutableRefObject<{ path: string } | null>;
  setInsertOpen: (open: boolean) => void;
  requestConvertRef: React.MutableRefObject<() => void>;
  canUnlinkNodeRef: React.MutableRefObject<(id: string) => boolean>;
  unlinkNodeRef: React.MutableRefObject<(id: string) => Promise<void>>;
  openCodeDockRef: React.MutableRefObject<(() => boolean) | undefined | null>;
  setNodesHidden?: (nodeIds: readonly string[], hidden: boolean) => void;
  moveStructure?: (nodeId: string, dir: StructureMoveDir) => void;
  wrapInDiv?: (nodeIds: readonly string[]) => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object';
}

export function useUndoShortcuts(deps: UndoShortcutsDeps) {
  const {
    undo,
    redo,
    removeNodes,
    duplicateNode,
    copyNode,
    pasteNode,
    flushSave,
    showToast,
    pageStateRef,
    selectedIdRef,
    appModeRef,
    nodeClipboardRef,
    cmsOpenRef,
    selectionKeysRef,
    projectRef,
    setInsertOpen,
    requestConvertRef,
    canUnlinkNodeRef,
    unlinkNodeRef,
    openCodeDockRef,
    setNodesHidden,
    moveStructure,
    wrapInDiv,
  } = deps;

  // Keyboard: ⌘Y redoes (⌘Z/⇧⌘Z go through the menu); Delete/Backspace
  // removes, ⌘D duplicates — unless the user is typing in a field.
  // ⌘C/⌘V go through the menu on macOS and are handled in the IPC effect.
  // global-shortcut: redo (⌘Y), deleteElement, duplicateElement, insert, focusStructureSearch, makeComponent, editCodeForSelection, focusSelectorField, hideElement, moveStructureUp/Down/Out/In, wrapInDiv — dispatched through the matcher.
  useDomListener(() => document, 'keydown', (e) => {
    if (!(e instanceof KeyboardEvent)) return;
    const command = matchEvent(e, appModeRef.current);
    switch (command) {
      case 'redo': {
        e.preventDefault();
        if (styleFieldOwnsAppUndo(e.target)) {
          void redo();
        } else if (isInTextField(e.target)) {
          void ipc.native.redo();
        } else {
          void redo();
        }
        return;
      }
      case 'insert': {
        if (!pageStateRef.current.pageState?.editable) return;
        e.preventDefault();
        setInsertOpen(true);
        return;
      }
      case 'focusStructureSearch': {
        e.preventDefault();
        useWorkspaceStore.getState().setView('manager', STRUCTURE_TAB);
        useSelectionStore.getState().setStructureSearchFocus((n) => n + 1);
        return;
      }
      case 'makeComponent': {
        if (!pageStateRef.current.pageState?.editable) return;
        const convertIds = useSelectionStore.getState().selectedIds.filter((id) => id !== 'frontmatter');
        if (convertIds.length !== 1) return;
        if (!selectedIdRef.current || selectedIdRef.current === 'frontmatter')
          return;
        e.preventDefault();
        requestConvertRef.current();
        return;
      }
      case 'unlinkComponent': {
        const unlinkIds = useSelectionStore.getState().selectedIds.filter((id) => id !== 'frontmatter');
        if (unlinkIds.length !== 1) return;
        const unlinkId = selectedIdRef.current;
        if (!unlinkId || !canUnlinkNodeRef.current(unlinkId)) return;
        e.preventDefault();
        void unlinkNodeRef.current(unlinkId);
        return;
      }
      case 'focusSelectorField': {
        if (!selectedIdRef.current) return;
        e.preventDefault();
        useWorkspaceStore.getState().setView('inspector', 'style');
        useSelectionStore.getState().setSelectorFocus((n) => n + 1);
        return;
      }
      case 'editCodeForSelection': {
        if (!pageStateRef.current.pageState?.editable) return;
        if (openCodeDockRef.current?.()) e.preventDefault();
        return;
      }
      case 'deleteElement': {
        if (useWorkspaceStore.getState().interaction) return;
        const ids = useSelectionStore.getState().selectedIds.filter((id) => id !== 'frontmatter');
        if (ids.length === 0 || !pageStateRef.current.pageState?.editable) return;
        e.preventDefault();
        removeNodes(ids);
        return;
      }
      case 'duplicateElement': {
        if (useWorkspaceStore.getState().interaction) return;
        const dupIds = useSelectionStore.getState().selectedIds.filter((id) => id !== 'frontmatter');
        const selId = dupIds.at(-1) ?? selectedIdRef.current;
        if (!selId || selId === 'frontmatter') return;
        if (!pageStateRef.current.pageState?.editable) return;
        e.preventDefault();
        duplicateNode(selId);
        return;
      }
      case 'renameLabel': {
        if (!isInStructure(e.target)) return;
        const renameIds = useSelectionStore.getState().selectedIds.filter((id) => id !== 'frontmatter');
        if (renameIds.length !== 1) return;
        const selId = selectedIdRef.current;
        if (!selId || selId === 'frontmatter') return;
        if (!pageStateRef.current.pageState?.editable) return;
        e.preventDefault();
        useSelectionStore.getState().setLabelRenameTick((n) => n + 1);
        return;
      }
      case 'hideElement': {
        if (!isInStructure(e.target)) return;
        const ids = useSelectionStore.getState().selectedIds.filter((id) => id !== 'frontmatter');
        const pageState = pageStateRef.current.pageState;
        if (ids.length === 0 || !pageState?.editable || !pageState.model || !setNodesHidden) return;
        e.preventDefault();
        const allHidden = ids.every((id) => {
          const node = findNodeById(pageState.model?.nodes, id);
          return !!node && hasProps(node) && node.props?.['hidden']?.type === 'bare';
        });
        setNodesHidden(ids, !allHidden);
        return;
      }
      case 'moveStructureUp':
      case 'moveStructureDown':
      case 'moveStructureOut':
      case 'moveStructureIn': {
        if (!isInStructure(e.target)) return;
        const moveIds = useSelectionStore.getState().selectedIds.filter((id) => id !== 'frontmatter');
        const selId = moveIds.at(-1) ?? selectedIdRef.current;
        if (!selId || selId === 'frontmatter') return;
        if (!pageStateRef.current.pageState?.editable) return;
        if (!moveStructure) return;
        e.preventDefault();
        const dir: StructureMoveDir = command === 'moveStructureUp' ? 'up'
          : command === 'moveStructureDown' ? 'down'
            : command === 'moveStructureOut' ? 'out'
              : 'in';
        moveStructure(selId, dir);
        return;
      }
      case 'wrapInDiv': {
        if (!isInStructure(e.target)) return;
        const ids = useSelectionStore.getState().selectedIds.filter((id) => id !== 'frontmatter');
        if (ids.length === 0 || !pageStateRef.current.pageState?.editable) return;
        if (!wrapInDiv) return;
        e.preventDefault();
        wrapInDiv(ids);
        return;
      }
    }
  });

  // Command palette (#761): the same undo/redo the menu runs. No text-field
  // hand-off — the field with focus is the palette's own search box, and its
  // typing is not what the user picked Undo to reverse.
  useExternalSync(() => {
    register('undo', () => void undo());
    register('redo', () => void redo());
    register('renameLabel', () => {
      const selId = selectedIdRef.current;
      if (!selId || selId === 'frontmatter') return;
      if (!pageStateRef.current.pageState?.editable) return;
      useSelectionStore.getState().setLabelRenameTick((n) => n + 1);
    });
    register('focusStructureSearch', () => {
      useWorkspaceStore.getState().setView('manager', STRUCTURE_TAB);
      useSelectionStore.getState().setStructureSearchFocus((n) => n + 1);
    });
  }, [undo, redo]);

  // Application-menu shortcuts: on macOS the native menu consumes ⌘Z/⌘C/⌘V
  // and ⇧⌘Z before the DOM sees them, so those arrive here via IPC instead.
  // ⌘Y is the one binding with no menu item and reaches the keyboard handler
  // instead. The focus check uses isInTextField so SELECT is included (#152).
  useSubscription(() => {
    const offs = [
      // ⌘Z is a menu accelerator, so the key never reaches the page: whatever
      // this decides is the only undo there is.
      //
      // Typing has its own, and the field is the only thing that knows what was
      // typed — a rename half-finished in a text box is not an entry on the
      // app's stack. So a field gets its own undo handed back to it.
      //
      // A Style panel token value field or the raw CSS editor is the exception.
      // Its burst is one command on this stack, recorded while it still has
      // focus, so the shortcut must not walk that field's own text history.
      //
      // Everything else is the app's. It used to run only while a page was open
      // and the CMS was closed, which left every view that ISN'T a page unable
      // to undo anything it had recorded: the variables panel, the assets
      // panel, the CMS itself. A command carries its own inverse and needs no
      // page — and a snapshot without one is dropped rather than applied, which
      // undo already does.
      ipc.menu.on('undo', () => {
        if (styleFieldOwnsAppUndo(document.activeElement)) {
          undo();
          return;
        }
        if (isInTextField(document.activeElement)) {
          ipc.native.undo();
          return;
        }
        undo();
      }),
      ipc.menu.on('redo', () => {
        if (styleFieldOwnsAppUndo(document.activeElement)) {
          redo();
          return;
        }
        if (isInTextField(document.activeElement)) {
          ipc.native.redo();
          return;
        }
        redo();
      }),
      ipc.menu.on('copy', () => {
        if (
          isInTextField(document.activeElement) ||
          String(window.getSelection() || '')
        ) {
          ipc.native.copy();
          return;
        }
        const selId = selectedIdRef.current;
        if (
          selId &&
          pageStateRef.current.pageState?.editable &&
          !cmsOpenRef.current
        ) {
          copyNode(selId);
        }
      }),
      ipc.menu.on('cut', () => {
        if (
          isInTextField(document.activeElement) ||
          String(window.getSelection() || '')
        ) {
          ipc.native.cut();
          return;
        }
        const selId = selectedIdRef.current;
        if (
          !selId ||
          !pageStateRef.current.pageState?.editable ||
          cmsOpenRef.current
        ) {
          return;
        }
        const ids = useSelectionStore.getState().selectedIds.filter((id) => id !== 'frontmatter');
        copyNode(selId);
        removeNodes(ids.length > 0 ? ids : [selId]);
      }),
      ipc.menu.on('paste', () => {
        if (isInTextField(document.activeElement)) {
          ipc.native.paste();
          return;
        }
        if (
          nodeClipboardRef.current &&
          pageStateRef.current.pageState?.editable &&
          !cmsOpenRef.current
        ) {
          pasteNode();
        }
      }),
      // ⇧⌘C — the selection's file:line trail, for pasting into an AI chat.
      // Copies markup coordinates, not markup: ⌘C already does the node.
      ipc.menu.on('copySelection', async () => {
        // The lines are read off the file on disk, and typing is saved on a
        // 300 ms debounce — land the pending edit first or they're one edit old.
        await flushSave();
        const res = await ipc.src.copySelection({
          projectPath: projectRef.current?.path,
          keys: selectionKeysRef.current,
        });
        const copied = res.ok && isRecord(res.value) && res.value['ok'] === true;
        if (copied) showToast('Selection copied — paste it into your AI chat.');
        else showToast('Nothing selected to copy.', 'error');
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [undo, redo, copyNode, pasteNode, removeNodes, flushSave, showToast]);
}
