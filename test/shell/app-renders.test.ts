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
import App from '../../electron-renderer/app/App.tsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.join(__dirname, '..', '..', 'electron-renderer');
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
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: () => null });
    vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {});
    vi.stubGlobal('WebGL2RenderingContext', function WebGL2RenderingContext() {});
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));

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
        get: (target, prop) => {
          if (prop in target) return Reflect.get(target, prop);
          if (typeof prop === 'string' && prop.startsWith('on')) return () => () => {};
          return noop;
        },
      }
    );
    vi.stubGlobal('bridge', bridge);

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
    vi.unstubAllGlobals();
  });

  test('the app renders without throwing', async () => {
    const errors: string[] = [];
    const realError = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args.map((a) => (a && typeof a === 'object' && 'stack' in a ? String((a as { stack: unknown }).stack) : String(a))).join(' '));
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

    expect(!threw, ['the app renders without throwing', threw ? (threw instanceof Error ? threw.stack : String(threw)) : undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const tdz = errors.find((e) => /before initialization/.test(e));
    expect(!tdz, ['no hook reads something declared later in the component', tdz && `${tdz.split('\n').slice(0, 3).join('\n    ')}\n    → move that hook below the declaration it names`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const other = errors.filter((e) => !/before initialization/.test(e) && /Error|Warning: Failed/.test(e));
    expect(other.length === 0, ['nothing else was reported during render', other.slice(0, 2).map((e) => e.split('\n')[0]).join('\n    ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(container.innerHTML.length > 0, 'something was actually rendered').toBe(true);
  });

  test('App.jsx wires usePageModel and no longer owns the mutation stack', () => {
    const source = fs.readFileSync(path.join(SRC_DIR, 'app', 'App.tsx'), 'utf8');
    expect(source).toMatch(/usePageModel\(/);
    const leftover = [
      ['mutateModel', /\bmutateModel\b/],
      ['droppedRef', /\bdroppedRef\b/],
      ['pushHistory', /\bpushHistory\b/],
      ['scheduleSave', /\bscheduleSave\b/],
      ['scheduleSaveRef', /\bscheduleSaveRef\b/],
      ['historyRef', /\bhistoryRef\b/],
      ['snapshotOf', /\bsnapshotOf\b/],
      ['applySnapshot', /\bapplySnapshot\b/],
      ['pushCommandRef', /\bpushCommandRef\b/],
    ] as const;
    const found = leftover.filter(([, re]) => re.test(source)).map(([name]) => name);
    expect(found.length === 0, ['App.jsx no longer owns the mutation stack', found.length ? `still defines or uses: ${found.join(', ')}` : ''].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(source).not.toMatch(/const setProp = useCallback/);
    expect(source).not.toMatch(/const setProps = useCallback/);
    expect(source).not.toMatch(/const moveNode = useCallback/);
    expect(source).not.toMatch(/const removeNode = useCallback/);
    expect(source).not.toMatch(/const duplicateNode = useCallback/);
    expect(source).not.toMatch(/const setNodeText = useCallback/);
    expect(source).not.toMatch(/const renameProp = useCallback/);
    expect(source).not.toMatch(/const changeElementTag = useCallback/);
    expect(source).not.toMatch(/const setComment = useCallback/);
    expect(source).not.toMatch(/const toggleElseBranch = useCallback/);
    expect(source).not.toMatch(/const setFrontmatter = useCallback/);
    expect(source).not.toMatch(/const setExtraFrontmatter = useCallback/);
    expect(source).not.toMatch(/const setNodeContent = useCallback/);
    expect(source).not.toMatch(/const setNodeInline = useCallback/);
    expect(source).not.toMatch(/const undo = useCallback/);
    expect(source).not.toMatch(/const redo = useCallback/);
    expect(source).not.toMatch(/const pushCommand = useCallback/);
    expect(source).not.toMatch(/const flushSave = useCallback/);
    expect(source).not.toMatch(/const dropPageHistory = useCallback/);
    expect(source).not.toMatch(/const setAssetProp = useCallback/);
    expect(source).not.toMatch(/const pasteNode = useCallback/);
    expect(source).not.toMatch(/\beditModel\b/);
    expect(source).not.toMatch(/producePageModel/);
  });

  test('compositor does not import the animations prototype', () => {
    const source = fs.readFileSync(path.join(SRC_DIR, 'app', 'App.tsx'), 'utf8');
    expect(source).not.toMatch(/prototypes\/animations/);
    expect(source).not.toMatch(/\banimOpen\b/);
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
    expect(native.length === 0, ['no native confirm() or alert() survives in the app', native.length ? `found ${native.length}: ${[...new Set(native)].join(', ')}` : ''].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
