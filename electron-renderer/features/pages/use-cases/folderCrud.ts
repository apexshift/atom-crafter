// consumer: create, rename, and delete folder use-cases (#704)
import type { PageRepo } from '../../../platform/pageRepo.ts';
import type { ScanPage, ConfirmDialog } from './pageCrud.ts';

type ToastKind = 'info' | 'error' | 'success';

type RescanResult = { pages: ScanPage[] } | null;

// ----------------------------------------------------------------
// createFolder
// ----------------------------------------------------------------

export type CreateFolderCollaborators = {
  pageRepo: Pick<PageRepo, 'createFolder'>;
  showToast: (msg: string, kind: ToastKind) => void;
  rescan: (projectPath: string) => Promise<RescanResult>;
};

export type CreateFolderContext = {
  projectPath: string;
  existingFolders: ReadonlySet<string>;
};

export async function createFolder(
  deps: CreateFolderCollaborators,
  ctx: CreateFolderContext,
): Promise<string | null> {
  let name = 'new-folder';
  for (let i = 2; ctx.existingFolders.has(name); i++) name = `new-folder-${i}`;
  const cfr = await deps.pageRepo.createFolder({
    projectPath: ctx.projectPath,
    dir: name,
  });
  if (!cfr.ok) {
    deps.showToast(cfr.error.message, 'error');
    return null;
  }
  await deps.rescan(ctx.projectPath);
  return name;
}

// ----------------------------------------------------------------
// renameFolder
// ----------------------------------------------------------------

export type RenameFolderCollaborators = {
  pageRepo: Pick<PageRepo, 'renameFolder'>;
  showToast: (msg: string, kind: ToastKind) => void;
  rescan: (projectPath: string) => Promise<RescanResult>;
  selectPage: (page: ScanPage) => void;
};

export type RenameFolderContext = {
  projectPath: string;
  from: string;
  to: string;
  currentPage: { path?: string; name: string } | null;
};

export async function renameFolder(
  deps: RenameFolderCollaborators,
  ctx: RenameFolderContext,
): Promise<void> {
  const rfr = await deps.pageRepo.renameFolder({
    projectPath: ctx.projectPath,
    from: ctx.from,
    to: ctx.to,
  });
  if (!rfr.ok) {
    deps.showToast(rfr.error.message, 'error');
    return;
  }
  const result = await deps.rescan(ctx.projectPath);
  if (!result) return;
  const cur = ctx.currentPage;
  if (cur && !result.pages.some((p) => p.path === cur.path)) {
    const newName = cur.name.startsWith(ctx.from + '/')
      ? ctx.to + cur.name.slice(ctx.from.length)
      : null;
    const np = newName ? result.pages.find((p) => p.name === newName) : null;
    if (np) deps.selectPage(np);
  }
}

// ----------------------------------------------------------------
// deleteFolder
// ----------------------------------------------------------------

export type DeleteFolderCollaborators = {
  pageRepo: Pick<PageRepo, 'deleteFolder'>;
  showToast: (msg: string, kind: ToastKind) => void;
  confirm: ConfirmDialog;
  rescan: (projectPath: string) => Promise<RescanResult>;
  selectPage: (page: ScanPage) => void;
  setNoPage: () => void;
};

export type DeleteFolderContext = {
  projectPath: string;
  dir: string;
  pageCount: number;
  currentPage: { path?: string; name: string } | null;
};

export async function deleteFolder(
  deps: DeleteFolderCollaborators,
  ctx: DeleteFolderContext,
): Promise<void> {
  const inside = ctx.pageCount
    ? `the ${ctx.pageCount} page${ctx.pageCount === 1 ? '' : 's'} inside it and `
    : '';
  if (
    !(await deps.confirm({
      title: `Delete the folder "${ctx.dir}"?`,
      body: `This removes ${inside}the folder from disk.`,
      confirmLabel: 'Delete folder',
      danger: true,
    }))
  ) {
    return;
  }
  const dfr = await deps.pageRepo.deleteFolder({
    projectPath: ctx.projectPath,
    dir: ctx.dir,
  });
  if (!dfr.ok) {
    deps.showToast(dfr.error.message, 'error');
    return;
  }
  const result = await deps.rescan(ctx.projectPath);
  if (!result) return;
  const cur = ctx.currentPage;
  if (cur && !result.pages.some((p) => p.path === cur.path)) {
    const next = result.pages[0] || null;
    if (next) deps.selectPage(next);
    else deps.setNoPage();
  }
}
