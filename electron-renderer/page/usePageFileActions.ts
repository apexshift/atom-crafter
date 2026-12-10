// consumer: editor session — page and folder CRUD bound to the open project (#706)
//
// React bindings over the page/folder use-cases (#704). Each one rescans
// the project afterwards and keeps the selection on a page that still exists.

import { useCallback, type RefObject } from "react";
import { pageRepo } from "../repos/pageRepo";
import { confirmDialog } from "../primitives/ui/ConfirmDialog.jsx";
import { usePageStore, filePathOf, type CurrentPage } from "../client/page/usePageStore";
import {
  createPage as createPageUseCase,
  deletePage as deletePageUseCase,
  movePage as movePageUseCase,
  renamePage as renamePageUseCase,
} from "./use-cases/pageCrud.ts";
import { err } from "../../shared/result.ts";
import {
  createFolder as createFolderUseCase,
  renameFolder as renameFolderUseCase,
  deleteFolder as deleteFolderUseCase,
} from "./use-cases/folderCrud.ts";
import type { EditorPageState } from "./usePageModel";
import type { ScanPage } from "../features/pages/PagesPanel.tsx";

export type PageFileActionsDeps = {
  showToast: (msg: string, kind?: string) => void;
  selectPage: (page: ScanPage) => unknown;
  setPageState: (s: EditorPageState) => void;
  pageStateRef: RefObject<{ currentPage: CurrentPage | null }>;
};

const rescan = (p: string) => usePageStore.getState().rescan(p);

export function usePageFileActions({ showToast, selectPage, setPageState, pageStateRef }: PageFileActionsDeps) {
  const project = usePageStore((s) => s.project);
  const scan = usePageStore((s) => s.scan);
  const currentPage = usePageStore((s) => s.currentPage);

  const setNoPage = useCallback(() => {
    usePageStore.setState({ currentPage: null });
    setPageState(null);
  }, [setPageState]);

  const createPage = useCallback(
    async (name: string, layoutName?: string | null) => {
      if (!project) return;
      await createPageUseCase(
        { pageRepo, showToast, rescan, selectPage },
        { projectPath: project.path, name, layout: scan.layouts.find((l) => l.name === layoutName) || null },
      );
    },
    [project, scan.layouts, selectPage, showToast],
  );

  const deletePage = useCallback(
    async (page: ScanPage) => {
      if (!project) return;
      await deletePageUseCase(
        { pageRepo, showToast, confirm: confirmDialog, rescan, selectPage, setNoPage },
        { projectPath: project.path, page, currentPagePath: filePathOf(currentPage) },
      );
    },
    [project, currentPage, selectPage, setNoPage, showToast],
  );

  const movePageTo = useCallback(
    async (page: { path: string; name: string }, to: string) => {
      if (!project) return;
      await movePageUseCase(
        { pageRepo, showToast, rescan, selectPage },
        { projectPath: project.path, page, to, currentPagePath: filePathOf(pageStateRef.current?.currentPage) },
      );
    },
    [project, selectPage, showToast, pageStateRef],
  );

  const renamePageTo = useCallback(
    async (page: { path: string; name: string }, to: string) => {
      if (!project) return err({ code: 'INVALID' as const, message: 'No project is open.' });
      return renamePageUseCase(
        { pageRepo, showToast, rescan, selectPage },
        { projectPath: project.path, page, to, currentPagePath: filePathOf(pageStateRef.current?.currentPage) },
      );
    },
    [project, selectPage, showToast, pageStateRef],
  );

  const createPageFolder = useCallback(async () => {
    if (!project) return null;
    return createFolderUseCase(
      { pageRepo, showToast, rescan },
      { projectPath: project.path, existingFolders: new Set(scan.pageFolders || []) },
    );
  }, [project, scan, showToast]);

  const renamePageFolder = useCallback(
    async (from: string, to: string) => {
      if (!project) return;
      await renameFolderUseCase(
        { pageRepo, showToast, rescan, selectPage },
        { projectPath: project.path, from, to, currentPage: pageStateRef.current?.currentPage ?? null },
      );
    },
    [project, selectPage, showToast, pageStateRef],
  );

  const deletePageFolder = useCallback(
    async (dir: string, pageCount: number) => {
      if (!project) return;
      await deleteFolderUseCase(
        { pageRepo, showToast, confirm: confirmDialog, rescan, selectPage, setNoPage },
        { projectPath: project.path, dir, pageCount, currentPage: pageStateRef.current?.currentPage ?? null },
      );
    },
    [project, selectPage, setNoPage, showToast, pageStateRef],
  );

  return { createPage, deletePage, movePageTo, renamePageTo, createPageFolder, renamePageFolder, deletePageFolder };
}
