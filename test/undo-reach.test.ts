// What ⌘Z reaches.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, test, expect } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const read = (...p: string[]) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');

describe('undo-reach', () => {
  const app = read('src', 'App.jsx');
  const preload = read('electron', 'preload.js');
  const main = read('electron', 'main.js');

  // The handler, from the line that registers it to the one that registers redo.
  const undoHandler = app.slice(
    app.indexOf("window.avb.onMenu('undo'"),
    app.indexOf("window.avb.onMenu('copy'")
  );

  test('the undo handler is wired and unrestricted', () => {
    check('undo is wired to the menu at all', undoHandler.length > 0, 'no onMenu(undo) handler');
    check(
      'a page being open is no longer the price of undoing',
      !/pageStateRef\.current\.pageState\s*&&/.test(undoHandler),
      undoHandler.slice(0, 400)
    );
    check(
      'and neither is the CMS being closed',
      !/cmsOpenRef\.current/.test(undoHandler),
      undoHandler.slice(0, 400)
    );
    check('undo still runs', /\bundo\(\);/.test(undoHandler), undoHandler.slice(0, 400));
    check('and redo', /\bredo\(\);/.test(undoHandler), undoHandler.slice(0, 400));
  });

  test('typing gets its own native undo/redo back', () => {
    check(
      'typing gets its own undo back',
      /if \(inEditable\(\)\) \{\s*window\.avb\.nativeUndo/.test(undoHandler),
      'a field would lose its undo to the app\'s stack'
    );
    check(
      'and its own redo',
      /if \(inEditable\(\)\) \{\s*window\.avb\.nativeRedo/.test(undoHandler),
      undoHandler.slice(0, 600)
    );
    check(
      'which means a field, a box or anything a caret is in',
      /el\.tagName === 'INPUT' \|\| el\.tagName === 'TEXTAREA' \|\| el\.isContentEditable/.test(app),
      'inEditable no longer covers the three'
    );
  });

  test('the bridge exposes native undo/redo', () => {
    check('the bridge offers a native undo', /nativeUndo: invoke\('native:undo'\)/.test(preload));
    check('and a native redo', /nativeRedo: invoke\('native:redo'\)/.test(preload));
    check(
      'answered by the window that has the caret in it',
      /ipcMain\.handle\('native:undo'[\s\S]{0,120}webContents\.undo\(\)/.test(main),
      'native:undo does not reach webContents'
    );
    check(
      'and the same for redo',
      /ipcMain\.handle\('native:redo'[\s\S]{0,120}webContents\.redo\(\)/.test(main)
    );
  });

  test('the variables panel records its edits', () => {
    const vars = read('src', 'panels', 'VariablesView.jsx');
    for (const [what, near] of [
      ['a value', 'const save = useCallback'],
      ['a new variable', 'const add = useCallback'],
      ['a row moved', 'const move = useCallback'],
      ['a group moved', 'const moveGroup = useCallback'],
      ['a group added', 'const duplicateSection = useCallback'],
      ['a group deleted', 'const deleteSection = useCallback'],
      ['a heading renamed', 'const retitle = useCallback'],
    ] as [string, string][]) {
      const at = vars.indexOf(near);
      const body = at === -1 ? '' : vars.slice(at, at + 1400);
      check(
        `the variables panel records ${what}`,
        at !== -1 && /writeWithUndo\(/.test(body),
        at === -1 ? `${near} is gone` : body.slice(0, 200)
      );
    }
    check(
      'and a rename records its own inverse',
      /onRecordUndo\?\.\(\{[\s\S]{0,200}undo: \(\) => apply\(back\)/.test(vars),
      'renaming would have nothing to undo with'
    );
    check(
      'a multi-file edit is recorded as all of its files',
      /const list = \[\.\.\.new Set\(\(Array\.isArray\(rels\) \? rels : \[rels\]\)/.test(vars),
      'writeWithUndo still takes one file'
    );
  });

  test('other panels record their edits', () => {
    const assets = read('src', 'panels', 'AssetsPanel.jsx');
    check('the assets panel records a move', /onRecordUndo\?\.\(\{/.test(assets));
    const cms = read('src', 'panels', 'CmsView.jsx');
    check('and the CMS records a save', /onRecordUndo\(\{/.test(cms));
  });
});
