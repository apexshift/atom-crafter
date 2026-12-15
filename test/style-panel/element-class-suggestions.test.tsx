// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore.ts';
import { SelectorPicker, type SelectorSuggestion } from '../../electron-renderer/features/style-panel/SelectorPicker.tsx';
import { HostReaderContext } from '../../electron-renderer/features/style-panel/styleStoreReader.ts';
import { fakeHostReader } from '../helpers/fakeHostReader.ts';

const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

describe('Add a selector and element classes', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    useSelectionStore.setState({ selectedIds: ['n2'] });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    useSelectionStore.setState({ selectedIds: [] });
  });

  async function show(suggestions: SelectorSuggestion[]) {
    const reader = fakeHostReader({
      nodes: [{ id: 'n2', kind: 'element', name: 'p' }],
      selectedId: 'n2',
      projectClasses: ['ace-8oo2erj1', 'atom-k3f9q2', 'atom-hero'],
      markupClasses: ['ace-8oo2erj1', 'atom-k3f9q2', 'atom-hero'],
    });
    await act(async () => {
      root.render(
        <HostReaderContext.Provider value={reader}>
          <SelectorPicker
            selectors={[]}
            suggestions={suggestions}
            activeSelector=""
            activePicked={false}
            busy={false}
            loading={false}
            onSelect={() => {}}
            onDeselect={() => {}}
            onAdd={() => {}}
          />
        </HostReaderContext.Provider>,
      );
    });
    const well = host.querySelector('.embed-editor_selector-well');
    if (!(well instanceof HTMLElement)) throw new Error('selector field missing');
    await act(async () => {
      well.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
  }

  async function type(value: string) {
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Add a selector"]');
    if (!input || !valueSetter) throw new Error('selector field did not open');
    await act(async () => {
      input.focus();
      valueSetter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  const offered = () => [...host.querySelectorAll('.embed-editor_suggest-sel')].map((el) => (el.textContent ?? '').trim());

  test('another element is not offered an element class from the project or markup lists', async () => {
    await show([]);
    await type('atom');
    expect(offered()).toEqual(['.atom-hero', '.atom-k3f9q2']);
    await type('k3f');
    expect(offered()).toEqual(['.atom-k3f9q2']);
    await type('ace');
    expect(offered()).toEqual([]);
  });

  test('the element still sees its own element class', async () => {
    await show([{ selector: '.ace-8oo2erj1', kind: 'class' }]);
    await type('ace');
    expect(offered()).toEqual(['.ace-8oo2erj1']);
  });
});
