// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore.ts';
import { SelectorPicker } from '../../electron-renderer/features/style-panel/SelectorPicker.tsx';
import { ClassRenamePreviewBody } from '../../electron-renderer/features/style-panel/classRenamePreview.tsx';
import type { MatchedSelector } from '../../electron-renderer/features/style-panel/lib/resolved.ts';
import { HostReaderContext } from '../../electron-renderer/features/style-panel/styleStoreReader.ts';
import { fakeHostReader } from '../helpers/fakeHostReader.ts';

function chip(text: string): MatchedSelector {
  return { text, key: text, specificity: [0, 1, 0], state: '', simple: true };
}

function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function press(input: HTMLInputElement, key: string) {
  input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

describe('Rename a class from its chip', () => {
  let host: HTMLDivElement;
  let root: Root;
  let selected: string[];
  let rename: ReturnType<typeof vi.fn<(from: string, to: string) => Promise<boolean>>>;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    selected = [];
    rename = vi.fn(async () => true);
    useSelectionStore.setState({ selectedIds: ['n1'] });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    useSelectionStore.setState({ selectedIds: [] });
  });

  async function show(activeSelector: string, selectors: MatchedSelector[]) {
    const reader = fakeHostReader({
      nodes: [{ id: 'n1', kind: 'element', name: 'h1' }],
      selectedId: 'n1',
      projectClasses: ['ace-k3f9q28b', 'card'],
      markupClasses: ['button-primary'],
      renameClass: rename,
    });
    await act(async () => {
      root.render(
        <HostReaderContext.Provider value={reader}>
          <SelectorPicker
            selectors={selectors}
            suggestions={[]}
            activeSelector={activeSelector}
            activePicked
            busy={false}
            loading={false}
            onSelect={(s) => selected.push(s)}
            onDeselect={() => {}}
            elementChip={{ kind: 'none' }}
            winnersOpen={false}
            onSelectElement={() => {}}
            onAdd={() => {}}
          />
        </HostReaderContext.Provider>,
      );
    });
  }

  const renameButton = (name: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="Rename .${name}"]`);
  const field = (name: string) => {
    const input = host.querySelector<HTMLInputElement>(`input[aria-label="New name for .${name}"]`);
    if (!input) throw new Error('rename field missing');
    return input;
  };

  test('only the active plain class chip offers a rename', async () => {
    await show('.ace-k3f9q28b', [chip('.ace-k3f9q28b'), chip('.card'), chip('.card:hover')]);
    expect(renameButton('ace-k3f9q28b')).not.toBeNull();
    expect(renameButton('card')).toBeNull();
    await show('.card:hover', [chip('.card:hover')]);
    expect(host.querySelector('button[aria-label^="Rename"]')).toBeNull();
  });

  test('renaming an element class picks the new chip', async () => {
    await show('.ace-k3f9q28b', [chip('.ace-k3f9q28b')]);
    await act(async () => { renameButton('ace-k3f9q28b')?.click(); });
    expect(field('ace-k3f9q28b').value).toBe('ace-k3f9q28b');
    await act(async () => { typeInto(field('ace-k3f9q28b'), 'hero-title'); });
    await act(async () => { press(field('ace-k3f9q28b'), 'Enter'); });
    expect(rename).toHaveBeenCalledWith('ace-k3f9q28b', 'hero-title');
    expect(selected).toEqual(['.hero-title']);
    expect(host.querySelector('input[aria-label^="New name"]')).toBeNull();
  });

  test('a taken or invalid name says which rule failed and is not submitted', async () => {
    await show('.card', [chip('.card')]);
    await act(async () => { renameButton('card')?.click(); });
    await act(async () => { typeInto(field('card'), 'button-primary'); });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('.button-primary is already used');
    expect(field('card').getAttribute('aria-invalid')).toBe('true');
    await act(async () => { press(field('card'), 'Enter'); });
    await act(async () => { typeInto(field('card'), '9lives'); });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('starts with a letter');
    await act(async () => { press(field('card'), 'Enter'); });
    expect(rename).not.toHaveBeenCalled();
  });

  test('Escape cancels and a refused rename keeps the field open', async () => {
    await show('.card', [chip('.card')]);
    await act(async () => { renameButton('card')?.click(); });
    await act(async () => { press(field('card'), 'Escape'); });
    expect(renameButton('card')).not.toBeNull();
    rename.mockResolvedValueOnce(false);
    await act(async () => { renameButton('card')?.click(); });
    await act(async () => { typeInto(field('card'), 'tile'); });
    await act(async () => { press(field('card'), 'Enter'); });
    expect(rename).toHaveBeenCalledWith('card', 'tile');
    expect(field('card').value).toBe('tile');
    expect(selected).toEqual([]);
  });
});

describe('ClassRenamePreviewBody', () => {
  test('lists the sites to rewrite and the ones it cannot, with the reason in words', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => {
      root.render(
        <ClassRenamePreviewBody
          preview={{
            rewrites: [{ file: 'src/pages/index.astro', line: 4, excerpt: '<div class="card">' }],
            blocked: [{ file: 'src/scripts/verify-classes.ts', line: 1, excerpt: 'el.classList.add("card")', reason: 'script-string' }],
          }}
        />,
      );
    });
    expect(host.textContent).toContain('Will rewrite (1)');
    expect(host.textContent).toContain('src/pages/index.astro:4');
    expect(host.textContent).toContain("Can't rewrite (1)");
    expect(host.textContent).toContain('src/scripts/verify-classes.ts:1 a string in a script');
    await act(async () => { root.unmount(); });
  });
});
