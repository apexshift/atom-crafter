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

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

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
        get: (target, prop) =>
          prop in target
            ? target[prop]
            : typeof prop === 'string' && prop.startsWith('on')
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
    check('the app listens for Close Project', menu.has('closeProject'), [...menu.keys()].join());
    check('and for Open Project', menu.has('openProject'), [...menu.keys()].join());
    check('and starts on the welcome screen', welcome(), container.innerHTML.slice(0, 120));
  });

  test('with nothing open there is nothing to leave', async () => {
    await fire('closeProject');
    check('closing with no project open does nothing', closed.length === 0, JSON.stringify(closed));
  });

  test('opening one from the menu when none is open', async () => {
    await fire('openProject');
    check('opening with no project open opens it', opened.includes('/projects/next'), opened.join());
    check('and the welcome screen gives way to it', !welcome(), 'still on the welcome screen');
  });

  test('leaving the one that is open', async () => {
    await fire('closeProject');
    check('closing tells main to let the project go', closed.length === 1, JSON.stringify(closed));
    check('with nothing to open next', closed[0] === null, JSON.stringify(closed));
  });

  test('switching to another one', async () => {
    dialogAnswer = { projectPath: '/projects/third' };
    await fire('openProject');
    check('switching lets the old project go', closed.length === 2, JSON.stringify(closed));
    check('and hands over the one to open next', closed[1] === '/projects/third', JSON.stringify(closed));
    check(
      'without opening it in the window that is going away',
      !opened.includes('/projects/third'),
      opened.join()
    );
  });

  test('a dialog nobody answered', async () => {
    dialogAnswer = null;
    await fire('openProject');
    check('cancelling the picker leaves the project alone', closed.length === 2, JSON.stringify(closed));
  });

  test('what main does with it', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8');
    check('the File menu offers a way in', /label: 'Open Project…'/.test(main), 'no Open Project item');
    check('and a way out', /label: 'Close Project'/.test(main), 'no Close Project item');
    const close = main.slice(main.indexOf("ipcMain.handle('project:close'"), main.indexOf("app.on('window-all-closed'"));
    check('letting go stops the dev server', /stopDevServer\(\)/.test(close), close.slice(0, 200));
    check('and the shells, which outlive a window', /cleanupTerminals\(\)/.test(close), close.slice(0, 200));
    check('and the watcher', /watcher\.close\(\)/.test(close), close.slice(0, 200));
    check('and puts the project out of reach', /openProjectRoot = null/.test(close), close.slice(0, 200));
    check(
      'and starts the window over, which is what lets the renderer go',
      /mainWindow\?\.webContents\.reload\(\)/.test(close),
      'the next project opens into the last one’s state'
    );
    check(
      'the project to open next is consumed as it is handed over',
      /const asked = pendingProject;\s*\n\s*pendingProject = null;/.test(main),
      'a pending project would be opened again on the next reload'
    );
    check(
      'and a window somebody CLOSED forgets what it had',
      /mainWindow\.on\('closed', \(\) => \{\s*\n\s*openProjectRoot = null;/.test(main),
      'the next window comes back holding the last project'
    );

    const preload = fs.readFileSync(path.join(__dirname, '..', 'electron', 'preload.js'), 'utf8');
    check(
      'the app can ask for both',
      /closeProject: invoke\('project:close'\)/.test(preload) && /pendingProject: invoke\('project:pending'\)/.test(preload),
      'the bridge is missing one'
    );
  });
});
