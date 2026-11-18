// @vitest-environment node
// What ⌘Z reaches.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, test, expect } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const read = (...p: string[]) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');

describe('undo-reach', () => {
  const app = read('src', 'App.tsx');
  const undoShortcuts = read('src', 'page', 'useUndoShortcuts.ts');
  const preload = read('electron', 'preload.ts');
  const main = read('electron', 'main.ts');

  // The handler lives in useUndoShortcuts.ts (extracted from App.tsx).
  // Slice from the undo registration to the copy registration.
  const undoHandlerSrc = undoShortcuts.search(/ipc\.menu\.on\(['"]undo['"]/);
  const undoHandlerEnd = undoShortcuts.search(/ipc\.menu\.on\(['"]copy['"]/);
  const undoHandler = undoHandlerSrc >= 0 && undoHandlerEnd > undoHandlerSrc
    ? undoShortcuts.slice(undoHandlerSrc, undoHandlerEnd)
    : app.slice(
        app.search(/ipc\.menu\.on\(['"]undo['"]/),
        app.search(/ipc\.menu\.on\(['"]copy['"]/)
      );

  test('the undo handler is wired and unrestricted', () => {
    expect(undoHandler.length > 0, ['undo is wired to the menu at all', 'no onMenu(undo) handler'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/pageStateRef\.current\.pageState\s*&&/.test(undoHandler), ['a page being open is no longer the price of undoing', undoHandler.slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/cmsOpenRef\.current/.test(undoHandler), ['and neither is the CMS being closed', undoHandler.slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/\bundo\(\);/.test(undoHandler), ['undo still runs', undoHandler.slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/\bredo\(\);/.test(undoHandler), ['and redo', undoHandler.slice(0, 400)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('typing gets its own native undo/redo back', () => {
    expect(/if \(isInTextField\(document\.activeElement\)\) \{\s*ipc\.native\.undo/.test(undoHandler), ['typing gets its own undo back', 'a field would lose its undo to the app\'s stack'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/if \(isInTextField\(document\.activeElement\)\) \{\s*ipc\.native\.redo/.test(undoHandler), ['and its own redo', undoHandler.slice(0, 600)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    // isInTextField moved to useUndoShortcuts.ts when that handler was extracted (#705).
    expect(/isInTextField/.test(app) || /isInTextField/.test(undoShortcuts), ['which means a field, a box, a select, or anything a caret is in', 'isInTextField is not used in App.jsx or useUndoShortcuts.ts'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the bridge exposes native undo/redo', () => {
    expect(/nativeUndo: invoke\('native:undo'\)/.test(preload), 'the bridge offers a native undo').toBe(true);
    expect(/nativeRedo: invoke\('native:redo'\)/.test(preload), 'and a native redo').toBe(true);
    expect(/ipcMain\.handle\('native:undo'[\s\S]{0,120}webContents\.undo\(\)/.test(main), ['answered by the window that has the caret in it', 'native:undo does not reach webContents'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/ipcMain\.handle\('native:redo'[\s\S]{0,120}webContents\.redo\(\)/.test(main), 'and the same for redo').toBe(true);
  });

  test('the variables panel records its edits', () => {
    const vars = read('src', 'panels', 'VariablesView.tsx');
    for (const [what, near] of [
      ['a value', 'const save = useCallback'],
      ['a new variable', 'const add = useCallback'],
      ['a row moved', 'const move = useCallback'],
      ['a group moved', 'const moveGroup = useCallback'],
      ['a group added', 'const duplicateSection = useCallback'],
      ['a group deleted', 'const deleteSection = useCallback'],
      ['a heading renamed', 'const retitle = useCallback'],
    ] satisfies [string, string][]) {
      const at = vars.indexOf(near);
      const body = at === -1 ? '' : vars.slice(at, at + 1400);
      expect(at !== -1 && /writeWithUndo\(/.test(body), [`the variables panel records ${what}`, at === -1 ? `${near} is gone` : body.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(/onRecordUndo\?\.\(\{[\s\S]{0,200}undo: \(\) => apply\(back\)/.test(vars), ['and a rename records its own inverse', 'renaming would have nothing to undo with'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/const list = \[\.\.\.new Set\(\(Array\.isArray\(rels\) \? rels : \[rels\]\)/.test(vars), ['a multi-file edit is recorded as all of its files', 'writeWithUndo still takes one file'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('other panels record their edits', () => {
    const assets = read('src', 'panels', 'AssetsPanel.tsx');
    expect(/onRecordUndo\?\.\(\{/.test(assets), 'the assets panel records a move').toBe(true);
    const cms = read('src', 'panels', 'CmsView.tsx');
    expect(/onRecordUndo\(\{/.test(cms), 'and the CMS records a save').toBe(true);
  });
});
