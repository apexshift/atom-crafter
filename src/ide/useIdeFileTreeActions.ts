// consumer: IdeShell only — its File tree actions.
// File tree data and CRUD for the IDE shell: lists project files, and
// opens / creates / renames / deletes entries by project-relative path.

import { useCallback } from 'react';
import { confirmDialog } from '../ui/ConfirmDialog.tsx';
import { ipc } from '../ipc/ipc.ts';
import { fileName } from './fileName.ts';
import { filterProjectRels } from './fileTreeModel.ts';
import {
  isPathOrUnder,
  joinRel,
  renameRel,
  sanitizeEntryName,
} from './fileTreeOps.ts';
import type { IdeModeController } from './ideModeController.ts';
import { useIdeFileListing } from './IdeFileTree.tsx';

export function joinProjectPath(root: string, rel: string): string {
  const base = root.endsWith('/') ? root.slice(0, -1) : root;
  return `${base}/${rel.replace(/^\/+/, '')}`;
}

export function useIdeFileTreeActions(
  controller: IdeModeController,
  projectPath: string,
  showToast: (msg: string, kind?: string) => void,
) {
  const listRels = useCallback(async (root: string) => {
    const r = await ipc.git.allFiles({ projectPath: root });
    if (!r.ok) {
      throw new Error(r.error.message || "Couldn't list project files");
    }
    const value = r.value;
    const files = Array.isArray(value) ? value : [];
    // Drop index-only deletions so the tree matches files on disk.
    const rels = files
      .filter((f) => {
        if (!f || typeof f !== 'object') return false;
        const status = (f as { status?: unknown }).status;
        return status !== 'D';
      })
      .map((f) =>
        typeof (f as { path?: unknown }).path === 'string'
          ? (f as { path: string }).path
          : '',
      )
      .filter(Boolean);
    return filterProjectRels(rels);
  }, []);

  const { rels, error: listError, reload: reloadTree } = useIdeFileListing(
    projectPath,
    listRels,
  );

  const openRel = useCallback(
    async (rel: string) => {
      const abs = joinProjectPath(projectPath, rel);
      const result = await controller.openTab(abs);
      if (!result.ok) {
        showToast(result.error || `Couldn't open ${rel}`, 'error');
      }
    },
    [controller, projectPath, showToast],
  );

  const createFileAt = useCallback(
    async (parentRel: string, rawName: string) => {
      const name = sanitizeEntryName(rawName);
      if (!name) {
        showToast('Enter a valid file name', 'error');
        return;
      }
      const rel = joinRel(parentRel, name);
      const result = await controller.createFile(joinProjectPath(projectPath, rel));
      if (!result.ok) {
        showToast(result.error || `Couldn't create ${rel}`, 'error');
        return;
      }
      reloadTree();
    },
    [controller, projectPath, showToast, reloadTree],
  );

  const createFolderAt = useCallback(
    async (parentRel: string, rawName: string) => {
      const name = sanitizeEntryName(rawName);
      if (!name) {
        showToast('Enter a valid folder name', 'error');
        return;
      }
      const rel = joinRel(parentRel, name);
      const result = await controller.createFolder(joinProjectPath(projectPath, rel));
      if (!result.ok) {
        showToast(result.error || `Couldn't create ${rel}`, 'error');
        return;
      }
      reloadTree();
    },
    [controller, projectPath, showToast, reloadTree],
  );

  const renameAt = useCallback(
    async (fromRel: string, rawName: string) => {
      const name = sanitizeEntryName(rawName);
      if (!name) {
        showToast('Enter a valid name', 'error');
        return;
      }
      const toRel = renameRel(fromRel, name);
      if (toRel === fromRel) return;
      const result = await controller.renamePath(
        joinProjectPath(projectPath, fromRel),
        joinProjectPath(projectPath, toRel),
      );
      if (!result.ok) {
        showToast(result.error || `Couldn't rename ${fromRel}`, 'error');
        return;
      }
      reloadTree();
    },
    [controller, projectPath, showToast, reloadTree],
  );

  const deleteAt = useCallback(
    async (rel: string) => {
      const abs = joinProjectPath(projectPath, rel);
      const dirty = controller
        .getBuffers()
        .some((b) => isPathOrUnder(b.path, abs) && b.dirty);

      const answer = await confirmDialog({
        title: dirty ? 'Delete with unsaved changes?' : 'Delete?',
        body: dirty
          ? `${fileName(rel)} has unsaved edits. Delete anyway and discard those changes?`
          : `Delete ${fileName(rel)}? This moves it to the Trash.`,
        confirmLabel: 'Delete',
        cancelLabel: 'Cancel',
        danger: true,
      });
      if (!answer) return;

      const result = await controller.deletePath(abs, { discardDirty: true });
      if (!result.ok) {
        showToast(('error' in result && result.error) || `Couldn't delete ${rel}`, 'error');
        return;
      }
      reloadTree();
    },
    [controller, projectPath, showToast, reloadTree],
  );

  return { rels, listError, openRel, createFileAt, createFolderAt, renameAt, deleteAt };
}
