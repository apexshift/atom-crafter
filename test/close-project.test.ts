// @vitest-environment jsdom
// Leaving a project.
// Ported from test/close-project.js

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import App from '../src/App.jsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const settle = (ms = 30) => new Promise<void>((r) => setTimeout(r, ms));

describe('close-project — a project you can leave', () => {
  const closed: (string | null)[] = [];
  const opened: string[] = [];
  let dialogAnswer: { projectPath: string } | null = { projectPath: '/projects/next' };
  const menu = new Map<string, (...args: any[]) => any>();
  const noop = async () => null;

  let container: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;

  const fire = async (channel: string, ...args: any[]) => {
    const cb = menu.get(channel);
    if (!cb) return false;
    await act(async () => {
      await cb(...args);
      await settle(40);
    });
    return true;
  };
  const welcome = () => !!container.querySelector('.welcome-mode, .welcome');

  beforeAll(async () => {
    (HTMLCanvasElement.prototype as any).getContext = () => null;
    (window as any).WebGLRenderingContext = (window as any).WebGLRenderingContext || function WebGLRenderingContext() {};
    (window as any).WebGL2RenderingContext = (window as any).WebGL2RenderingContext || function WebGL2RenderingContext() {};
    if (!window.matchMedia) {
      window.matchMedia = (() => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
      })) as any;
    }

    const bridge = new Proxy(
      {
        onMenu: (channel: string, cb: (...args: any[]) => any) => {
          menu.set(channel, cb);
          return () => menu.delete(channel);
        },
        openProjectDialog: async () => dialogAnswer,
        closeProject: async (next: string | null) => {
          closed.push(next ?? null);
          return { ok: true };
        },
        pendingProject: async () => null,
        scanProject: async (p: string) => {
          opened.push(p);
          return { pages: [], layouts: [], components: [] };
        },
        listProjectClasses: async () => [],
        startDevServer: async () => ({ url: 'http://localhost:4321' }),
        hasNodeModules: async () => true,
        gitInfo: async () => ({ isRepo: false }),
        gitLog: async () => ({ commits: [], atEnd: true }),
        gitWorktrees: async () => [],
        gitStatus: async () => [],
        recentProjects: async () => [],
        onCssChanged: () => () => {},
      } as Record<string, any>,
      {
        get: (target: Record<string, any>, prop: string | symbol) =>
          typeof prop === 'symbol' ? noop :
          prop in target
            ? target[prop]
            : prop.startsWith('on')
              ? () => () => {}
              : noop,
      }
    );
    (window as any).avb = bridge;

    container = document.createElement('div');
    container.id = 'root';
    document.body.appendChild(container);
    reactRoot = createRoot(container);
    await act(async () => {
      reactRoot.render(React.createElement(App));
      await settle(40);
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

  test('the menu is there to be asked', () => {
    expect(menu.has('closeProject'), ['the app listens for Close Project', [...menu.keys()].join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(menu.has('openProject'), ['and for Open Project', [...menu.keys()].join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(welcome(), ['and starts on the welcome screen', container.innerHTML.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('with nothing open there is nothing to leave', async () => {
    await fire('closeProject');
    expect(closed.length === 0, ['closing with no project open does nothing', JSON.stringify(closed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('opening one from the menu when none is open', async () => {
    await fire('openProject');
    expect(opened.includes('/projects/next'), ['opening with no project open opens it', opened.join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!welcome(), ['and the welcome screen gives way to it', 'still on the welcome screen'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('leaving the one that is open', async () => {
    await fire('closeProject');
    expect(closed.length === 1, ['closing tells main to let the project go', JSON.stringify(closed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(closed[0] === null, ['with nothing to open next', JSON.stringify(closed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('switching to another one', async () => {
    dialogAnswer = { projectPath: '/projects/third' };
    await fire('openProject');
    expect(closed.length === 2, ['switching lets the old project go', JSON.stringify(closed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(closed[1] === '/projects/third', ['and hands over the one to open next', JSON.stringify(closed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!opened.includes('/projects/third'), ['without opening it in the window that is going away', opened.join()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a dialog nobody answered', async () => {
    dialogAnswer = null;
    await fire('openProject');
    expect(closed.length === 2, ['cancelling the picker leaves the project alone', JSON.stringify(closed)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what main does with it', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
    expect(/label: 'Open Project…'/.test(main), ['the File menu offers a way in', 'no Open Project item'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/label: 'Close Project'/.test(main), ['and a way out', 'no Close Project item'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const close = main.slice(main.indexOf("ipcMain.handle('project:close'"), main.indexOf("app.on('window-all-closed'"));
    expect(/stopDevServer\(\)/.test(close), ['letting go stops the dev server', close.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/cleanupTerminals\(\)/.test(close), ['and the shells, which outlive a window', close.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/cleanupWatch\(\)/.test(close), ['and the watcher', close.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/cleanupGit\(\)/.test(close), ['and leftover preview checkouts', close.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/openProjectRoot = null/.test(close), ['and puts the project out of reach', close.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/mainWindow\?\.webContents\.reload\(\)/.test(close), ['and starts the window over, which is what lets the renderer go', 'the next project opens into the last one’s state'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/const asked = pendingProject;\s*\n\s*pendingProject = null;/.test(main), ['the project to open next is consumed as it is handed over', 'a pending project would be opened again on the next reload'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/mainWindow\.on\('closed', \(\) => \{\s*\n\s*cleanupAll\(\);\s*\n\s*openProjectRoot = null;/.test(main), ['and a window somebody CLOSED forgets what it had, after teardown', 'the next window comes back holding the last project'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const preload = fs.readFileSync(path.join(__dirname, '..', 'electron', 'preload.js'), 'utf8');
    expect(/closeProject: invoke\('project:close'\)/.test(preload) && /pendingProject: invoke\('project:pending'\)/.test(preload), ['the app can ask for both', 'the bridge is missing one'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
