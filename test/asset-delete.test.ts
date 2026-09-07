// @vitest-environment jsdom
// Getting rid of an asset.
// Ported from test/asset-delete.js

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import AssetsPanel from '../src/panels/AssetsPanel.jsx';
import { ConfirmHost } from '../src/ui/ConfirmDialog.jsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const settle = (ms = 30) => new Promise<void>((r) => setTimeout(r, ms));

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
          React.createElement(AssetsPanel, {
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
      check(`there is ${what}`, false);
      return false;
    }
    await act(async () => {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
    return true;
  };

  beforeAll(async () => {
    (window as any).avb = {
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
    };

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
    delete (window as any).avb;
  });

  test('the tile has one, and only one thing in it', async () => {
    check('the assets are on screen', tiles().length === 2, String(tiles().length));
    check('every tile has a menu button', tiles().every((t) => t.querySelector('.asset-tile-menu')));
    check('which says what it is for', /photo\.jpg/.test(menuButton(0)?.getAttribute('aria-label') || ''), menuButton(0)?.getAttribute('aria-label') ?? undefined);
    check('and nothing is open yet', rows().length === 0, rows().join());

    await press(menuButton(0), 'a menu button on the first tile');
    check('pressing it opens a menu', rows().length > 0, container.innerHTML.slice(0, 160));
    check('with Delete in it', rows().includes('Delete'), rows().join());
    check('and nothing else', rows().length === 1, rows().join());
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
    check('choosing Delete asks first', !!dialog(), document.body.innerHTML.slice(-200));
    check('and has not deleted anything yet', deleted.length === 0, deleted.join());

    const said = await answer('cancel');
    check('the dialog can be answered', said, [...document.querySelectorAll('button')].map((b) => b.textContent).join('|'));
    check('saying no deletes nothing', deleted.length === 0, deleted.join());

    await press(menuButton(0), 'the menu button again');
    await press(deleteRow(), 'the Delete row again');
    await answer('delete');
    check('saying yes deletes the file it was opened on', deleted.join() === 'public/photo.jpg', deleted.join());
  });

  test('and never while an asset is being picked', async () => {
    await render({ pick: { mediaKind: 'image', current: 'public/photo.jpg', onPick: () => {} } });
    check('picking hides the menus', tiles().every((t) => !t.querySelector('.asset-tile-menu')), container.innerHTML.slice(0, 200));
  });

  test('the file goes somewhere it can be got back from', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
    const handler = main.slice(main.indexOf("ipcMain.handle('assets:delete'"), main.indexOf('// Text assets (css/js'));
    check('deleting sends the file to the bin', /shell\.trashItem\(abs\)/.test(handler), handler.slice(0, 300));
    check('never unlinks it outright', !/unlinkSync|rmSync/.test(handler), handler.slice(0, 300));
    check('and only inside the asset roots', /assetAbs\(projectPath, rel\)/.test(handler), handler.slice(0, 200));
    const panel = fs.readFileSync(path.join(__dirname, '..', 'src', 'panels', 'AssetsPanel.jsx'), 'utf8');
    check('the dialog says where it went', /moves to your Bin/.test(panel), 'the confirm does not say what happens');
  });
});
