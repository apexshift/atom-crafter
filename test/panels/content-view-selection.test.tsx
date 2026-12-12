// @vitest-environment jsdom

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import ContentView from '../../electron-renderer/features/cms/ContentView.jsx';
import { queryAs } from '../helpers/dom.ts';

function asLoose(c: unknown): React.ComponentType<Record<string, unknown>> {
  if (typeof c !== 'function') throw new Error('expected component');
  return c as React.ComponentType<Record<string, unknown>>;
}

const settle = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const COLLECTION = { name: 'notes', editable: true, schema: null, loader: { kind: 'glob' } };

const note = (id: string) => ({
  id,
  title: id,
  file: `src/content/notes/${id}.md`,
  data: { title: id },
  hasBody: false,
});

let entries = ['first-note', 'untitled-1', 'untitled-2'].map(note);
let fireCmsChanged: () => void = () => {};

function makeBridge() {
  return {
    contentEntries: async () => ({ collection: COLLECTION, entries, parsed: false, readOnly: false }),
    contentTargets: async () => ({ targets: [] }),
    validateContentEntry: async () => ({ ok: true, issues: [] }),
    contentRenamePlan: async () => ({ move: { kind: 'file' }, pointers: [] }),
    renameContentEntry: async ({ from, to }: { from: string; to: string }) => {
      entries = entries.map((e) => (e.id === from ? note(to) : e)).sort((a, b) => a.id.localeCompare(b.id));
      return { ok: true };
    },
    listAssets: async () => ({ entries: [] }),
    onAssetsChanged: () => () => {},
    onCmsChanged: (fn: () => void) => {
      fireCmsChanged = fn;
      return () => {};
    },
  };
}

describe('ContentView selection', () => {
  let container: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;

  beforeEach(() => {
    entries = ['first-note', 'untitled-1', 'untitled-2'].map(note);
    vi.stubGlobal('bridge', makeBridge());
    container = document.createElement('div');
    document.body.appendChild(container);
    reactRoot = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      reactRoot.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
  });

  const mount = async () => {
    await act(async () => {
      reactRoot.render(
        React.createElement(asLoose(ContentView), { project: { path: '/fake' }, name: 'notes', hidden: false, onClose: () => {} })
      );
      await settle(60);
    });
  };

  const selected = () => container.querySelector('[role="option"][aria-selected="true"]')?.id;

  const click = async (el: Element) => {
    await act(async () => {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(20);
    });
  };

  test('an entry added above the selected one leaves the selection on it', async () => {
    await mount();
    await click(queryAs(container, '#cms-entry-untitled-2', HTMLElement));
    expect(selected()).toBe('cms-entry-untitled-2');

    entries = ['first-note', 'from-disk', 'untitled-1', 'untitled-2'].map(note);
    await act(async () => {
      fireCmsChanged();
      await settle(20);
    });

    expect(container.querySelectorAll('[role="option"]').length).toBe(4);
    expect(selected()).toBe('cms-entry-untitled-2');
  });

  test('a renamed entry stays selected under its new id', async () => {
    await mount();
    await click(queryAs(container, '#cms-entry-untitled-1', HTMLElement));
    await click(queryAs(container, '.content-id', HTMLElement));
    const input = queryAs(container, '#content-rename-id', HTMLInputElement);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'aaa');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const buttons = () => [...container.querySelectorAll('.content-rename button')];
    const check = buttons().find((b) => b.textContent?.includes('Check'));
    if (!check) throw new Error(`no check button in ${buttons().map((b) => b.textContent).join(', ')}`);
    await click(check);
    const confirm = buttons().find((b) => b.textContent?.startsWith('Rename and update'));
    if (!confirm) throw new Error('no confirm button');
    await click(confirm);

    expect(selected()).toBe('cms-entry-aaa');
  });
});
