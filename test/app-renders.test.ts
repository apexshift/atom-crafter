// @vitest-environment jsdom
// Does the app render at all.
//
// One check, for one failure: App.jsx is ~4000 lines of hooks in a single
// component, and a hook whose dependency array names something declared
// further down the component throws
//
//   ReferenceError: Cannot access 'x' before initialization
//
// the moment React calls the function. A dependency array is evaluated during
// render, not when the callback runs, so this is not caught by lint, not
// caught by the build, and not caught by any of the other tests here — they
// all exercise modules rather than the component. What the user sees is a
// black screen and nothing else.
//
// It has happened once, to `showToast`, and it will happen again: the fix for
// it is to move a block of hooks, and moving hooks is exactly the edit that
// causes it. So this renders the real component once, with the preload bridge
// stubbed, and fails if it throws.
//
// Deliberately shallow — it renders with no project open, which is the state
// the app starts in. That is enough to evaluate every hook in the component,
// which is the whole point.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import App from '../src/App.jsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.join(__dirname, '..', 'src');

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);

const NATIVE_CALL = /(?<![.\w])(?:window\.)?(confirm|alert)\s*\(/g;

function walkSource(dir: string, files: string[] = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSource(full, files);
    else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

describe('app-renders — App mounts without a hook TDZ error', () => {
  let container: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;

  beforeAll(() => {
    (HTMLCanvasElement.prototype as any).getContext = () => null;
    (window as any).WebGLRenderingContext = function WebGLRenderingContext() {};
    (window as any).WebGL2RenderingContext = function WebGL2RenderingContext() {};
    window.matchMedia = () =>
      ({ matches: false, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;

    const noop = async () => null;
    const bridge = new Proxy(
      {
        gitInfo: async () => ({ isRepo: false }),
        gitLog: async () => ({ commits: [], atEnd: true }),
        gitWorktrees: async () => [],
        gitStatus: async () => [],
        recentProjects: async () => [],
        onCssChanged: () => () => {},
      },
      {
        get: (target, prop) =>
          prop in target
            ? (target as any)[prop]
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
  });

  afterAll(async () => {
    await act(async () => {
      reactRoot.unmount();
    });
    container.remove();
    delete (window as any).avb;
    delete (window as any).WebGLRenderingContext;
    delete (window as any).WebGL2RenderingContext;
  });

  test('the app renders without throwing', async () => {
    const errors: string[] = [];
    const realError = console.error;
    console.error = (...args: any[]) => {
      errors.push(args.map((a) => (a && a.stack) || String(a)).join(' '));
    };

    let threw: unknown = null;
    try {
      await act(async () => {
        reactRoot.render(React.createElement(App));
      });
    } catch (err) {
      threw = err;
    } finally {
      console.error = realError;
    }

    check('the app renders without throwing', !threw, threw ? ((threw as Error).stack || String(threw)) : undefined);

    const tdz = errors.find((e) => /before initialization/.test(e));
    check(
      'no hook reads something declared later in the component',
      !tdz,
      tdz && `${tdz.split('\n').slice(0, 3).join('\n    ')}\n    → move that hook below the declaration it names`
    );

    const other = errors.filter((e) => !/before initialization/.test(e) && /Error|Warning: Failed/.test(e));
    check(
      'nothing else was reported during render',
      other.length === 0,
      other.slice(0, 2).map((e) => e.split('\n')[0]).join('\n    ')
    );

    check('something was actually rendered', container.innerHTML.length > 0);
  });

  test('no native confirm() or alert() survives in the app', () => {
    const native: string[] = [];
    for (const file of walkSource(SRC_DIR)) {
      const source = fs.readFileSync(file, 'utf8');
      for (const m of source.matchAll(NATIVE_CALL)) {
        const hit = m[0];
        if (/confirmDialog|confirmLabel/.test(hit)) continue;
        const lineStart = source.lastIndexOf('\n', m.index) + 1;
        const lineEnd = source.indexOf('\n', m.index);
        const line = source.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
        if (/^\s*(\/\/|\*)/.test(line) || /`confirm\(\)`/.test(line)) continue;
        native.push(hit);
      }
    }
    check(
      'no native confirm() or alert() survives in the app',
      native.length === 0,
      native.length ? `found ${native.length}: ${[...new Set(native)].join(', ')}` : ''
    );
  });
});
