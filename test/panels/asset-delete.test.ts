// @vitest-environment jsdom
// Getting rid of an asset.
// Ported from test/asset-delete.js

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import AssetsPanel from '../../src/panels/AssetsPanel.jsx';
import { ConfirmHost } from '../../src/ui/ConfirmDialog.jsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const settle = (ms = 30) => new Promise<void>((r) => setTimeout(r, ms));
function asLoose(c: unknown): React.ComponentType<Record<string, unknown>> {
  if (typeof c !== 'function') throw new Error('expected component');
  return c as React.ComponentType<Record<string, unknown>>;
}

describe('asset-delete — the ⋯ on a tile', () => {
  const FILES = [
    { rel: 'public/photo.jpg', name: 'photo.jpg', parent: 'public', abs: '/p/public/photo.jpg', isDir: false, size: 12 },
    { rel: 'public/notes.txt', name: 'notes.txt', parent: 'public', abs: '/p/public/notes.txt', isDir: false, size: 4 },
  ];
  const deleted: string[] = [];
  const toasts: string[] = [];

  let container: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;

  const render = async (props: Record<string, unknown> = {}) => {
    await act(async () => {
      reactRoot.render(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(asLoose(AssetsPanel), {
            project: { path: '/p' },
            showToast: (m: string) => toasts.push(m),
            onOpenFile: () => {},
            onRecordUndo: () => {},
            ...props,
          }),
          React.createElement(ConfirmHost)
        )
      );
      await settle(60);
    });
  };

  const tiles = () => [...container.querySelectorAll('.asset-tile')];
  const menuButton = (i: number) => tiles()[i]?.querySelector('.asset-tile-menu');
  const rows = () => [...document.querySelectorAll('.more-menu-item')].map((b) => b.textContent!.trim());
  const press = async (el: Element | null | undefined, what = 'something to press') => {
    if (!el) {
      expect(false, `there is ${what}`).toBe(true);
      return false;
    }
    await act(async () => {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
    return true;
  };

  beforeAll(async () => {
    vi.stubGlobal('bridge', {
      listAssets: async () => ({
        entries: [{ rel: 'public', name: 'public', parent: '', isDir: true }, ...FILES],
      }),
      onAssetsChanged: () => () => {},
      deleteAsset: async ({ rel }: { rel: string }) => {
        deleted.push(rel);
        return { ok: true };
      },
      renameAsset: async () => ({ ok: true }),
      moveAsset: async () => ({ ok: true }),
      assetThumb: async () => ({ dataUrl: null }),
      getFilePath: () => '',
    });

    container = document.createElement('div');
    container.id = 'root';
    document.body.appendChild(container);
    reactRoot = createRoot(container);
    await render({});
    await act(async () => {
      container.querySelector('.asset-folder')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(30);
    });
  });

  afterAll(async () => {
    await act(async () => {
      reactRoot.unmount();
      await settle(10);
    });
    container.remove();
    vi.unstubAllGlobals();
  });

  test('the tile has one, and only one thing in it', async () => {
    expect(tiles().length === 2, ['the assets are on screen', String(tiles().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(tiles().every((t) => t.querySelector('.asset-tile-menu')), 'every tile has a menu button').toBe(true);
    expect(/photo\.jpg/.test(menuButton(0)?.getAttribute('aria-label') || ''), ['which says what it is for', menuButton(0)?.getAttribute('aria-label') ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rows().length === 0, ['and nothing is open yet', rows().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await press(menuButton(0), 'a menu button on the first tile');
    expect(rows().length > 0, ['pressing it opens a menu', container.innerHTML.slice(0, 160)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rows().includes('Delete'), ['with Delete in it', rows().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(rows().length === 1, ['and nothing else', rows().join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('it asks before it does it', async () => {
    const dialog = () => document.querySelector('.confirm-dialog, .confirm, [role="alertdialog"]');
    const answer = async (label: string) => {
      const button = [...document.querySelectorAll('button')].find((b) => b.textContent!.trim().toLowerCase() === label);
      if (!button) return false;
      await press(button, `a "${label}" button`);
      await act(async () => {
        await settle(40);
      });
      return true;
    };

    const deleteRow = () => [...document.querySelectorAll('.more-menu-item')].find((b) => b.textContent!.trim() === 'Delete');
    await press(deleteRow(), 'a Delete row');
    expect(!!dialog(), ['choosing Delete asks first', document.body.innerHTML.slice(-200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(deleted.length === 0, ['and has not deleted anything yet', deleted.join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const said = await answer('cancel');
    expect(said, ['the dialog can be answered', [...document.querySelectorAll('button')].map((b) => b.textContent).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(deleted.length === 0, ['saying no deletes nothing', deleted.join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await press(menuButton(0), 'the menu button again');
    await press(deleteRow(), 'the Delete row again');
    await answer('delete');
    expect(deleted.join() === 'public/photo.jpg', ['saying yes deletes the file it was opened on', deleted.join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('and never while an asset is being picked', async () => {
    await render({ pick: { mediaKind: 'image', current: 'public/photo.jpg', onPick: () => {} } });
    expect(tiles().every((t) => !t.querySelector('.asset-tile-menu')), ['picking hides the menus', container.innerHTML.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the file goes somewhere it can be got back from', () => {
    const assetsSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron', 'assets', 'assets.ts'), 'utf8');
    const handler = assetsSrc.slice(assetsSrc.indexOf("ipcMain.handle('assets:delete'"), assetsSrc.indexOf("ipcMain.handle('assets:readText'"));
    expect(/shell\.trashItem\(abs\)/.test(handler), ['deleting sends the file to the bin', handler.slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/unlinkSync|rmSync/.test(handler), ['never unlinks it outright', handler.slice(0, 300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/assetAbs\(root, rel\)/.test(handler), ['and only inside the asset roots', handler.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const panel = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'panels', 'AssetsPanel.tsx'), 'utf8');
    expect(/moves to your Bin/.test(panel), ['the dialog says where it went', 'the confirm does not say what happens'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
