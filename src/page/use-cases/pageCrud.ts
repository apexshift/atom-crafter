// consumer: create, delete, move, and rename page use-cases (#704, #938)
import type { PageRepo } from '../../repos/pageRepo.ts';
import type { PageRenameResult } from '../../../shared/ipcContracts.ts';
import { err } from '../../../shared/result.ts';

type ToastKind = 'info' | 'error' | 'success';

export type ConfirmDialog = (opts: {
  title: string;
  body: string;
  confirmLabel: string;
  danger: boolean;
}) => Promise<unknown>;

/** Minimal page shape required by callers and repo operations. */
export type ScanPage = { path: string; name: string; route: string };

/** Minimal layout shape forwarded to pageRepo.create. */
export type PageLayout = { path: string; name: string; folder?: string } | null;

type RescanResult = { pages: ScanPage[] } | null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object';
}

// ----------------------------------------------------------------
// createPage
// ----------------------------------------------------------------

export type CreatePageCollaborators = {
  pageRepo: Pick<PageRepo, 'create'>;
  showToast: (msg: string, kind: ToastKind) => void;
  rescan: (projectPath: string) => Promise<RescanResult>;
  selectPage: (page: ScanPage) => void;
};

export type CreatePageContext = {
  projectPath: string;
  name: string;
  layout: PageLayout;
};

export async function createPage(
  deps: CreatePageCollaborators,
  ctx: CreatePageContext,
): Promise<void> {
  const cp = await deps.pageRepo.create({
    projectPath: ctx.projectPath,
    name: ctx.name,
    layout: ctx.layout,
  });
  if (!cp.ok) {
    deps.showToast(cp.error.message, 'error');
    return;
  }
  const pagePath =
    isRecord(cp.value) && typeof cp.value.pagePath === 'string' ? cp.value.pagePath : null;
  if (!pagePath) return;
  const result = await deps.rescan(ctx.projectPath);
  if (!result) return;
  const page = result.pages.find((p) => p.path === pagePath);
  if (page) deps.selectPage(page);
  deps.showToast(`Created ${ctx.name}.astro`, 'success');
}

// ----------------------------------------------------------------
// deletePage
// ----------------------------------------------------------------

export type DeletePageCollaborators = {
  pageRepo: Pick<PageRepo, 'delete'>;
  showToast: (msg: string, kind: ToastKind) => void;
  confirm: ConfirmDialog;
  rescan: (projectPath: string) => Promise<RescanResult>;
  selectPage: (page: ScanPage) => void;
  setNoPage: () => void;
};

export type DeletePageContext = {
  projectPath: string;
  page: ScanPage;
  currentPagePath: string | null;
};

export async function deletePage(
  deps: DeletePageCollaborators,
  ctx: DeletePageContext,
): Promise<void> {
  if (
    !(await deps.confirm({
      title: `Delete ${ctx.page.name}?`,
      body: 'This removes the file from disk. It can be brought back from History if it was saved in a version.',
      confirmLabel: 'Delete page',
      danger: true,
    }))
  ) {
    return;
  }
  const dp = await deps.pageRepo.delete(ctx.page.path);
  if (!dp.ok) {
    deps.showToast(dp.error.message, 'error');
    return;
  }
  const result = await deps.rescan(ctx.projectPath);
  if (!result) return;
  if (ctx.currentPagePath === ctx.page.path) {
    const next = result.pages[0] || null;
    if (next) deps.selectPage(next);
    else deps.setNoPage();
  }
  deps.showToast(`Deleted ${ctx.page.name}`, 'success');
}

// ----------------------------------------------------------------
// movePage
// ----------------------------------------------------------------

export type MovePageCollaborators = {
  pageRepo: Pick<PageRepo, 'move'>;
  showToast: (msg: string, kind: ToastKind) => void;
  rescan: (projectPath: string) => Promise<RescanResult>;
  selectPage: (page: ScanPage) => void;
};

export type MovePageContext = {
  projectPath: string;
  page: { path: string; name: string };
  to: string;
  currentPagePath: string | null;
};

export async function movePage(
  deps: MovePageCollaborators,
  ctx: MovePageContext,
): Promise<void> {
  const mp = await deps.pageRepo.move({
    projectPath: ctx.projectPath,
    from: ctx.page.path,
    to: ctx.to,
  });
  if (!mp.ok) {
    deps.showToast(mp.error.message, 'error');
    return;
  }
  const newPath =
    isRecord(mp.value) && typeof mp.value.newPath === 'string' ? mp.value.newPath : null;
  if (!newPath) return;
  const result = await deps.rescan(ctx.projectPath);
  if (!result) return;
  if (ctx.currentPagePath === ctx.page.path) {
    const np = result.pages.find((p) => p.path === newPath);
    if (np) deps.selectPage(np);
  }
}

// ----------------------------------------------------------------
// renamePage
// ----------------------------------------------------------------

export type RenamePageCollaborators = {
  pageRepo: Pick<PageRepo, 'rename'>;
  showToast: (msg: string, kind: ToastKind) => void;
  rescan: (projectPath: string) => Promise<RescanResult>;
  selectPage: (page: ScanPage) => void;
};

export type RenamePageContext = {
  projectPath: string;
  page: { path: string; name: string };
  to: string;
  currentPagePath: string | null;
};

function fileBase(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

export async function renamePage(
  deps: RenamePageCollaborators,
  ctx: RenamePageContext,
): Promise<PageRenameResult> {
  let result: PageRenameResult;
  try {
    result = await deps.pageRepo.rename({ from: ctx.page.path, to: ctx.to });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return err({ code: 'INVALID', message });
  }
  if (!result.ok) {
    if (result.error.code !== 'CONFLICT') deps.showToast(result.error.message, 'error');
    return result;
  }
  const renamedFile = result.value.renamedFile;
  const scanned = await deps.rescan(ctx.projectPath);
  if (scanned && ctx.currentPagePath === ctx.page.path) {
    const next = scanned.pages.find((p) => p.path === renamedFile);
    if (next) deps.selectPage(next);
  }
  const files = result.value.updatedFiles;
  const count = files.length;
  const names = files.map(fileBase).join(', ');
  deps.showToast(
    count === 0 ? 'Renamed page' : `Updated ${count} ${count === 1 ? 'file' : 'files'}: ${names}`,
    'success',
  );
  return result;
}
