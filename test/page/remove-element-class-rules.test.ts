// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, test, vi } from 'vitest';
import { usePageModel, type PersistPage } from '../../electron-renderer/features/pages/usePageModel';
import { dropClassRules } from '../../electron-renderer/features/pages/use-cases/elementClassSheets.ts';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore';
import type { StyleRepo } from '../../electron-renderer/platform/styleRepo.ts';
import { isDigest, type Digest } from '../../shared/domain/paths.ts';
import type { Node, PageModel } from '../../engine/page/pageModel';
import { page } from '../helpers/pageModel.ts';

const SHEET = [
  'h1 { margin: 0; }',
  '.ace-8oo2erj1 { color: red; }',
  '.ace-8oo2erj1:hover { color: blue; }',
  '@media (min-width: 40rem) { .ace-8oo2erj1 { color: pink; } }',
].join('\n');

const ELEMENTS = SHEET;

const BLOCK = '.ace-8oo2erj1::before { content: ""; }\np { a: 1; }';

function digest(): Digest {
  const value = '0'.repeat(64);
  if (!isDigest(value)) throw new Error('bad digest');
  return value;
}

function h1(id: string, cls: string): Node {
  return { id, kind: 'element', name: 'h1', props: { class: { type: 'string', value: cls } }, children: [] };
}

function styleOf(model: PageModel | null | undefined): string | undefined {
  return model?.nodes.find((n) => n.kind === 'raw')?.inner;
}

function mount(model: PageModel, usedElsewhere: readonly string[] = []) {
  const files: Record<string, string> = {
    '/p/src/styles/verify.css': SHEET,
    '/p/src/styles/elements.css': ELEMENTS,
  };
  const repo: Pick<StyleRepo, 'listFiles' | 'readFile' | 'writeFile'> = {
    listFiles: async () => ({ ok: true, value: { files: Object.keys(files).map((path) => ({ path })) } }),
    readFile: async (path) => ({ ok: true, value: { css: files[path] ?? '' } }),
    writeFile: async ({ filePath, css }) => {
      files[filePath] = css;
      return { ok: true, value: { ok: true, digest: digest() } };
    },
  };
  const persistPage = vi.fn<PersistPage>(async () => ({ ok: true, source: '', digest: 'a'.repeat(64) }));
  let current: ReturnType<typeof usePageModel> | undefined;
  function Harness() {
    current = usePageModel({
      insertables: [],
      showToast: vi.fn(),
      persistPage,
      setSelectedId: useSelectionStore.getState().setSelectedId,
      dropClassRules: (gone) => dropClassRules(repo, async (names) => names.filter((n) => usedElsewhere.includes(n)), '/p', gone),
    });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => root.render(React.createElement(Harness)));
  const hook = () => {
    if (!current) throw new Error('not rendered');
    return current;
  };
  act(() => hook().setPageState({ editable: true, path: 'src/pages/index.astro', model }));
  const settle = () => act(async () => {
    await vi.waitFor(() => expect(hook().canUndo()).toBe(true));
  });
  return { hook, files, settle, unmount: () => act(() => root.unmount()) };
}

const SHEET_PATH = '/p/src/styles/verify.css';
const ELEMENTS_PATH = '/p/src/styles/elements.css';
const style = (inner: string): Node => ({ id: 's', kind: 'raw', name: 'style', inner });

describe('deleting an element removes its element class rules', () => {
  test.each([
    ['removeNodes', (h: ReturnType<typeof usePageModel>) => h.removeNodes(['a'])],
    ['removeNode', (h: ReturnType<typeof usePageModel>) => h.removeNode('a')],
  ])('%s drops plain, state and @media rules from elements.css only, and one undo brings them back', async (_, remove) => {
    const model = page([h1('a', 'title ace-8oo2erj1'), style(BLOCK)]);
    const { hook, files, settle, unmount } = mount(model);
    act(() => remove(hook()));
    await settle();
    expect(files[ELEMENTS_PATH]).toBe('h1 { margin: 0; }');
    expect(files[SHEET_PATH]).toBe(SHEET);
    expect(styleOf(hook().pageState?.model)).toBe(BLOCK);
    expect(hook().historySteps.past).toHaveLength(1);

    await act(async () => {
      await hook().undo();
    });
    expect(hook().pageState?.model).toBe(model);
    expect(files[ELEMENTS_PATH]).toBe(ELEMENTS);
    expect(files[SHEET_PATH]).toBe(SHEET);
    expect(styleOf(hook().pageState?.model)).toBe(BLOCK);

    await act(async () => {
      await hook().redo();
    });
    expect(files[ELEMENTS_PATH]).toBe('h1 { margin: 0; }');
    expect(files[SHEET_PATH]).toBe(SHEET);
    expect(styleOf(hook().pageState?.model)).toBe(BLOCK);
    unmount();
  });

  test('keeps the rules while another element on the page shares the class', async () => {
    const { hook, files, settle, unmount } = mount(page([h1('a', 'ace-8oo2erj1'), h1('b', 'ace-8oo2erj1'), style(BLOCK)]));
    act(() => hook().removeNodes(['a']));
    await settle();
    expect(hook().pageState?.model?.nodes.map((n) => n.id)).toEqual(['b', 's']);
    expect(files[SHEET_PATH]).toBe(SHEET);
    expect(files[ELEMENTS_PATH]).toBe(ELEMENTS);
    expect(styleOf(hook().pageState?.model)).toBe(BLOCK);
    unmount();
  });

  test('keeps the rules while an element in another file uses the class', async () => {
    const { hook, files, settle, unmount } = mount(page([h1('a', 'ace-8oo2erj1'), style(BLOCK)]), ['ace-8oo2erj1']);
    act(() => hook().removeNodes(['a']));
    await settle();
    expect(hook().pageState?.model?.nodes.map((n) => n.id)).toEqual(['s']);
    expect(files[SHEET_PATH]).toBe(SHEET);
    expect(files[ELEMENTS_PATH]).toBe(ELEMENTS);
    expect(styleOf(hook().pageState?.model)).toBe(BLOCK);
    unmount();
  });

  test.each(['card', 'atom-title', 'atom-k3f9q2', 'header'])('a class that is not an element class keeps its rules: %s', async (name) => {
    const { hook, files, settle, unmount } = mount(page([h1('a', name), style(`.${name} { a: 1; }`)]));
    act(() => hook().removeNodes(['a']));
    await settle();
    expect(files[SHEET_PATH]).toBe(SHEET);
    expect(files[ELEMENTS_PATH]).toBe(ELEMENTS);
    expect(styleOf(hook().pageState?.model)).toBe(`.${name} { a: 1; }`);
    unmount();
  });
});
