// @vitest-environment node
// Page CRUD use-cases (#704): create, delete, move pages and create, rename,
// delete folders. Tests must not import the compositor or mock the IPC module.

import { describe, expect, test, vi } from 'vitest';
import {
  createPage,
  deletePage,
  movePage,
  renamePage,
  type CreatePageCollaborators,
  type DeletePageCollaborators,
  type MovePageCollaborators,
  type RenamePageCollaborators,
  type ScanPage,
} from '../../src/page/use-cases/pageCrud.ts';
import {
  createFolder,
  renameFolder,
  deleteFolder,
  type CreateFolderCollaborators,
  type RenameFolderCollaborators,
  type DeleteFolderCollaborators,
} from '../../src/page/use-cases/folderCrud.ts';
import type { IpcError } from '../../src/ipc/ipc.ts';

// ----------------------------------------------------------------
// Shared helpers
// ----------------------------------------------------------------

const PROJECT = '/proj';
const PAGE_A: ScanPage = { path: '/proj/src/pages/a.astro', name: 'a', route: '/a' };
const PAGE_B: ScanPage = { path: '/proj/src/pages/b.astro', name: 'b', route: '/b' };

const NO_PAGE_PATH: string | null = null;
const NO_CURRENT_PAGE: { path: string; name: string } | null = null;

function ok<T>(value: T) {
  return { ok: true as const, value };
}

function err(message: string): { ok: false; error: IpcError } {
  return { ok: false, error: { code: 'ipc/unknown', message } };
}

// ----------------------------------------------------------------
// createPage
// ----------------------------------------------------------------

describe('createPage', () => {
  function deps(overrides: Partial<CreatePageCollaborators> = {}): CreatePageCollaborators {
    return {
      pageRepo: {
        create: vi.fn(async () => ok({ pagePath: PAGE_A.path })),
      },
      showToast: vi.fn(),
      rescan: vi.fn(async () => ({ pages: [PAGE_A, PAGE_B] })),
      selectPage: vi.fn(),
      ...overrides,
    };
  }

  const ctx = { projectPath: PROJECT, name: 'a', layout: null };

  test('creates the page, rescans, selects the new page, and toasts success', async () => {
    const d = deps();
    await createPage(d, ctx);
    expect(d.pageRepo.create).toHaveBeenCalledWith({
      projectPath: PROJECT,
      name: 'a',
      layout: null,
    });
    expect(d.rescan).toHaveBeenCalledWith(PROJECT);
    expect(d.selectPage).toHaveBeenCalledWith(PAGE_A);
    expect(d.showToast).toHaveBeenCalledWith('Created a.astro', 'success');
  });

  test('toasts error and does not rescan when create fails', async () => {
    const d = deps({ pageRepo: { create: vi.fn(async () => err('disk full')) } });
    await createPage(d, ctx);
    expect(d.showToast).toHaveBeenCalledWith('disk full', 'error');
    expect(d.rescan).not.toHaveBeenCalled();
    expect(d.selectPage).not.toHaveBeenCalled();
  });

  test('does not select when rescan returns null', async () => {
    const d = deps({ rescan: vi.fn(async () => null) });
    await createPage(d, ctx);
    expect(d.selectPage).not.toHaveBeenCalled();
    // No success toast since we return early
    expect(d.showToast).not.toHaveBeenCalledWith('Created a.astro', 'success');
  });
});

// ----------------------------------------------------------------
// deletePage
// ----------------------------------------------------------------

describe('deletePage', () => {
  function deps(overrides: Partial<DeletePageCollaborators> = {}): DeletePageCollaborators {
    return {
      pageRepo: {
        delete: vi.fn(async () => ok({ ok: true as const })),
      },
      showToast: vi.fn(),
      confirm: vi.fn(async () => true),
      rescan: vi.fn(async () => ({ pages: [PAGE_B] })),
      selectPage: vi.fn(),
      setNoPage: vi.fn(),
      ...overrides,
    };
  }

  const ctx = {
    projectPath: PROJECT,
    page: PAGE_A,
    currentPagePath: NO_PAGE_PATH,
  };

  test('confirms, deletes, rescans, and toasts success', async () => {
    const d = deps();
    await deletePage(d, ctx);
    expect(d.confirm).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(d.pageRepo.delete).toHaveBeenCalledWith(PAGE_A.path);
    expect(d.rescan).toHaveBeenCalledWith(PROJECT);
    expect(d.showToast).toHaveBeenCalledWith('Deleted a', 'success');
  });

  test('does nothing when user declines confirm', async () => {
    const d = deps({ confirm: vi.fn(async () => false) });
    await deletePage(d, ctx);
    expect(d.pageRepo.delete).not.toHaveBeenCalled();
    expect(d.showToast).not.toHaveBeenCalled();
  });

  test('toasts error and does not rescan when delete fails', async () => {
    const d = deps({ pageRepo: { delete: vi.fn(async () => err('no such file')) } });
    await deletePage(d, ctx);
    expect(d.showToast).toHaveBeenCalledWith('no such file', 'error');
    expect(d.rescan).not.toHaveBeenCalled();
  });

  test('selects first remaining page when the deleted page was current', async () => {
    const d = deps();
    await deletePage(d, { ...ctx, currentPagePath: PAGE_A.path });
    expect(d.selectPage).toHaveBeenCalledWith(PAGE_B);
    expect(d.setNoPage).not.toHaveBeenCalled();
  });

  test('calls setNoPage when deleted page was current and no pages remain', async () => {
    const d = deps({ rescan: vi.fn(async () => ({ pages: [] })) });
    await deletePage(d, { ...ctx, currentPagePath: PAGE_A.path });
    expect(d.setNoPage).toHaveBeenCalled();
    expect(d.selectPage).not.toHaveBeenCalled();
  });

  test('does not change selection when a different page is current', async () => {
    const d = deps();
    await deletePage(d, { ...ctx, currentPagePath: PAGE_B.path });
    expect(d.selectPage).not.toHaveBeenCalled();
    expect(d.setNoPage).not.toHaveBeenCalled();
  });
});

// ----------------------------------------------------------------
// movePage
// ----------------------------------------------------------------

describe('movePage', () => {
  const newPath = '/proj/src/pages/blog/a.astro';
  const movedPage: ScanPage = { path: newPath, name: 'blog/a', route: '/blog/a' };

  function deps(overrides: Partial<MovePageCollaborators> = {}): MovePageCollaborators {
    return {
      pageRepo: {
        move: vi.fn(async () => ok({ newPath })),
      },
      showToast: vi.fn(),
      rescan: vi.fn(async () => ({ pages: [movedPage, PAGE_B] })),
      selectPage: vi.fn(),
      ...overrides,
    };
  }

  const ctx = {
    projectPath: PROJECT,
    page: PAGE_A,
    to: 'blog/a.astro',
    currentPagePath: NO_PAGE_PATH,
  };

  test('moves, rescans, and re-selects when the moved page was current', async () => {
    const d = deps();
    await movePage(d, { ...ctx, currentPagePath: PAGE_A.path });
    expect(d.pageRepo.move).toHaveBeenCalledWith({
      projectPath: PROJECT,
      from: PAGE_A.path,
      to: 'blog/a.astro',
    });
    expect(d.rescan).toHaveBeenCalledWith(PROJECT);
    expect(d.selectPage).toHaveBeenCalledWith(movedPage);
  });

  test('toasts error and does not rescan when move fails', async () => {
    const d = deps({ pageRepo: { move: vi.fn(async () => err('conflict')) } });
    await movePage(d, ctx);
    expect(d.showToast).toHaveBeenCalledWith('conflict', 'error');
    expect(d.rescan).not.toHaveBeenCalled();
  });

  test('does not change selection when a different page is current', async () => {
    const d = deps();
    await movePage(d, { ...ctx, currentPagePath: PAGE_B.path });
    expect(d.selectPage).not.toHaveBeenCalled();
  });
});

// ----------------------------------------------------------------
// renamePage
// ----------------------------------------------------------------

describe('renamePage', () => {
  const renamedFile = '/proj/src/pages/team.astro';

  function deps(overrides: Partial<RenamePageCollaborators> = {}): RenamePageCollaborators {
    return {
      pageRepo: {
        rename: vi.fn(async () => ({
          ok: true as const,
          value: { renamedFile, updatedFiles: ['/proj/src/layouts/Nav.astro'] },
        })),
      },
      showToast: vi.fn(),
      rescan: vi.fn(async () => ({ pages: [{ path: renamedFile, name: 'team.astro', route: '/team' }] })),
      selectPage: vi.fn(),
      ...overrides,
    };
  }

  const ctx = {
    projectPath: PROJECT,
    page: PAGE_A,
    to: 'team.astro',
    currentPagePath: PAGE_A.path,
  };

  test('rescans and toasts the relinked files', async () => {
    const d = deps();
    const result = await renamePage(d, ctx);
    expect(result.ok).toBe(true);
    expect(d.pageRepo.rename).toHaveBeenCalledWith({ from: PAGE_A.path, to: 'team.astro' });
    expect(d.rescan).toHaveBeenCalledWith(PROJECT);
    expect(d.showToast).toHaveBeenCalledWith('Updated 1 file: Nav.astro', 'success');
    expect(d.selectPage).toHaveBeenCalledWith({ path: renamedFile, name: 'team.astro', route: '/team' });
  });

  test('does not rescan when the name is already in use', async () => {
    const d = deps({
      pageRepo: {
        rename: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'CONFLICT' as const, existing: renamedFile, message: 'name already in use' },
        })),
      },
    });
    const result = await renamePage(d, ctx);
    expect(result.ok).toBe(false);
    expect(d.rescan).not.toHaveBeenCalled();
    expect(d.showToast).not.toHaveBeenCalled();
  });
});

// ----------------------------------------------------------------
// createFolder
// ----------------------------------------------------------------

describe('createFolder', () => {
  function deps(overrides: Partial<CreateFolderCollaborators> = {}): CreateFolderCollaborators {
    return {
      pageRepo: {
        createFolder: vi.fn(async () => ok({ ok: true as const })),
      },
      showToast: vi.fn(),
      rescan: vi.fn(async () => ({ pages: [] })),
      ...overrides,
    };
  }

  test('creates "new-folder" when the name is free and returns it', async () => {
    const d = deps();
    const result = await createFolder(d, { projectPath: PROJECT, existingFolders: new Set() });
    expect(d.pageRepo.createFolder).toHaveBeenCalledWith({ projectPath: PROJECT, dir: 'new-folder' });
    expect(d.rescan).toHaveBeenCalledWith(PROJECT);
    expect(result).toBe('new-folder');
  });

  test('increments the name to avoid conflicts', async () => {
    const d = deps();
    const existing = new Set(['new-folder', 'new-folder-2']);
    const result = await createFolder(d, { projectPath: PROJECT, existingFolders: existing });
    expect(d.pageRepo.createFolder).toHaveBeenCalledWith({ projectPath: PROJECT, dir: 'new-folder-3' });
    expect(result).toBe('new-folder-3');
  });

  test('toasts error and returns null when createFolder fails', async () => {
    const d = deps({ pageRepo: { createFolder: vi.fn(async () => err('no write')) } });
    const result = await createFolder(d, { projectPath: PROJECT, existingFolders: new Set() });
    expect(d.showToast).toHaveBeenCalledWith('no write', 'error');
    expect(result).toBeNull();
    expect(d.rescan).not.toHaveBeenCalled();
  });
});

// ----------------------------------------------------------------
// renameFolder
// ----------------------------------------------------------------

describe('renameFolder', () => {
  const blogPage: ScanPage = { path: '/proj/src/pages/posts/index.astro', name: 'posts/index', route: '/posts' };

  function deps(overrides: Partial<RenameFolderCollaborators> = {}): RenameFolderCollaborators {
    return {
      pageRepo: {
        renameFolder: vi.fn(async () => ok({ ok: true as const })),
      },
      showToast: vi.fn(),
      rescan: vi.fn(async () => ({ pages: [blogPage] })),
      selectPage: vi.fn(),
      ...overrides,
    };
  }

  const ctx = {
    projectPath: PROJECT,
    from: 'blog',
    to: 'posts',
    currentPage: NO_CURRENT_PAGE,
  };

  test('renames the folder and rescans', async () => {
    const d = deps();
    await renameFolder(d, ctx);
    expect(d.pageRepo.renameFolder).toHaveBeenCalledWith({
      projectPath: PROJECT,
      from: 'blog',
      to: 'posts',
    });
    expect(d.rescan).toHaveBeenCalledWith(PROJECT);
  });

  test('toasts error and does not rescan when rename fails', async () => {
    const d = deps({ pageRepo: { renameFolder: vi.fn(async () => err('locked')) } });
    await renameFolder(d, ctx);
    expect(d.showToast).toHaveBeenCalledWith('locked', 'error');
    expect(d.rescan).not.toHaveBeenCalled();
  });

  test('re-selects current page by new name when it lived inside the renamed folder', async () => {
    const d = deps();
    const currentPage = { path: '/proj/src/pages/blog/index.astro', name: 'blog/index' };
    await renameFolder(d, { ...ctx, currentPage });
    expect(d.selectPage).toHaveBeenCalledWith(blogPage);
  });

  test('does not select when current page is outside the renamed folder', async () => {
    const d = deps();
    await renameFolder(d, { ...ctx, currentPage: PAGE_A });
    expect(d.selectPage).not.toHaveBeenCalled();
  });
});

// ----------------------------------------------------------------
// deleteFolder
// ----------------------------------------------------------------

describe('deleteFolder', () => {
  function deps(overrides: Partial<DeleteFolderCollaborators> = {}): DeleteFolderCollaborators {
    return {
      pageRepo: {
        deleteFolder: vi.fn(async () => ok({ ok: true as const })),
      },
      showToast: vi.fn(),
      confirm: vi.fn(async () => true),
      rescan: vi.fn(async () => ({ pages: [PAGE_A] })),
      selectPage: vi.fn(),
      setNoPage: vi.fn(),
      ...overrides,
    };
  }

  const ctx = {
    projectPath: PROJECT,
    dir: 'blog',
    pageCount: 2,
    currentPage: NO_CURRENT_PAGE,
  };

  test('confirms with correct body for multi-page folder and deletes', async () => {
    const d = deps();
    await deleteFolder(d, ctx);
    expect(d.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Delete the folder "blog"?',
        body: 'This removes the 2 pages inside it and the folder from disk.',
        danger: true,
      }),
    );
    expect(d.pageRepo.deleteFolder).toHaveBeenCalledWith({ projectPath: PROJECT, dir: 'blog' });
    expect(d.rescan).toHaveBeenCalledWith(PROJECT);
  });

  test('uses singular page in body when there is only one page', async () => {
    const d = deps();
    await deleteFolder(d, { ...ctx, pageCount: 1 });
    expect(d.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'This removes the 1 page inside it and the folder from disk.' }),
    );
  });

  test('omits page count phrase for empty folder', async () => {
    const d = deps();
    await deleteFolder(d, { ...ctx, pageCount: 0 });
    expect(d.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'This removes the folder from disk.' }),
    );
  });

  test('does nothing when user declines confirm', async () => {
    const d = deps({ confirm: vi.fn(async () => false) });
    await deleteFolder(d, ctx);
    expect(d.pageRepo.deleteFolder).not.toHaveBeenCalled();
  });

  test('toasts error and does not rescan when delete fails', async () => {
    const d = deps({ pageRepo: { deleteFolder: vi.fn(async () => err('busy')) } });
    await deleteFolder(d, ctx);
    expect(d.showToast).toHaveBeenCalledWith('busy', 'error');
    expect(d.rescan).not.toHaveBeenCalled();
  });

  test('selects first remaining page when current was inside the deleted folder', async () => {
    const blogCurrent = { path: '/proj/src/pages/blog/index.astro', name: 'blog/index' };
    const d = deps();
    await deleteFolder(d, { ...ctx, currentPage: blogCurrent });
    expect(d.selectPage).toHaveBeenCalledWith(PAGE_A);
    expect(d.setNoPage).not.toHaveBeenCalled();
  });

  test('calls setNoPage when deleted folder held the only page', async () => {
    const blogCurrent = { path: '/proj/src/pages/blog/index.astro', name: 'blog/index' };
    const d = deps({ rescan: vi.fn(async () => ({ pages: [] })) });
    await deleteFolder(d, { ...ctx, currentPage: blogCurrent });
    expect(d.setNoPage).toHaveBeenCalled();
    expect(d.selectPage).not.toHaveBeenCalled();
  });
});
