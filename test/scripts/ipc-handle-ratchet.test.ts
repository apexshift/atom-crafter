// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { countIpcMainHandleCalls, findIpcMainHandleCalls } from '../../scripts/ipc-handle-ratchet.mjs';

let dir: string;

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function makeFile(rel: string, contents: string) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

describe('findIpcMainHandleCalls', () => {
  it('counts every ipcMain.handle call in a file', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipc-handle-ratchet-'));
    makeFile('electron-main/git/git.ts', "ipcMain.handle('a', f);\nipcMain.handle('b', g);\n");

    expect(findIpcMainHandleCalls(dir)).toEqual({ 'electron-main/git/git.ts': 2 });
  });

  it('skips electron-main/ipcHandle.ts, the one registrar', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipc-handle-ratchet-'));
    makeFile('electron-main/ipcHandle.ts', 'ipcMain.handle(channel, fn);\n');

    expect(findIpcMainHandleCalls(dir)).toEqual({});
  });

  it('does not count handle(), ipcMain.on, or a mention in a comment or string', () => {
    const text = [
      "handle('page:read', parsePageRead, fn);",
      "ipcMain.on('template:parse', fn);",
      '// ipcMain.handle is banned here',
      "const s = \"ipcMain.handle('x', f)\";",
    ].join('\n');

    expect(countIpcMainHandleCalls('pages.ts', text)).toBe(0);
  });
});
