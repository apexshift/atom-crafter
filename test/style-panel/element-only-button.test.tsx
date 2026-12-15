// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { useSelectionStore } from '../../electron-renderer/client/selection/useSelectionStore.ts';
import { SelectorPicker } from '../../electron-renderer/features/style-panel/SelectorPicker.tsx';
import type { MatchedSelector } from '../../electron-renderer/features/style-panel/lib/resolved.ts';
import type { HostNode } from '../../electron-renderer/features/style-panel/lib/host.ts';
import { HostReaderContext } from '../../electron-renderer/features/style-panel/styleStoreReader.ts';
import { isElementClass } from '../../shared/elementClass.ts';
import { fakeHostReader } from '../helpers/fakeHostReader.ts';

function chip(text: string): MatchedSelector {
  return { text, key: text, specificity: [0, 1, 0], state: '', simple: true };
}

describe('Style this element only', () => {
  let host: HTMLDivElement;
  let root: Root;
  let added: string[];
  let selected: string[];

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    added = [];
    selected = [];
    useSelectionStore.setState({ selectedIds: ['n1'] });
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    useSelectionStore.setState({ selectedIds: [] });
  });

  async function show(node: HostNode, selectors: MatchedSelector[] = []) {
    const reader = fakeHostReader({ nodes: [node], selectedId: node.id, projectClasses: ['card'] });
    await act(async () => {
      root.render(
        <HostReaderContext.Provider value={reader}>
          <SelectorPicker
            selectors={selectors}
            suggestions={[]}
            activeSelector=""
            activePicked={false}
            busy={false}
            loading={false}
            onSelect={(s) => selected.push(s)}
            onDeselect={() => {}}
            onAdd={(s) => added.push(s)}
          />
        </HostReaderContext.Provider>,
      );
    });
  }

  const button = () => {
    const found = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Style this element only');
    if (!found) throw new Error('Style this element only is missing');
    return found;
  };

  test('an element with no element class gets a new one and its chip is picked', async () => {
    await show({ id: 'n1', kind: 'element', name: 'h1' });
    await act(async () => { button().click(); });
    const minted = added[0] ?? '';
    expect(added).toHaveLength(1);
    expect(minted).toMatch(/^\.ace-[a-z0-9]{8}$/);
    expect(isElementClass(minted.slice(1))).toBe(true);
    expect(selected).toEqual([]);
  });

  test('an element that already has an element class picks that chip and adds nothing', async () => {
    await show({ id: 'n1', kind: 'element', name: 'h1', props: { class: { type: 'string', value: 'title ace-8oo2erj1' } } });
    await act(async () => { button().click(); });
    expect(selected).toEqual(['.ace-8oo2erj1']);
    expect(added).toEqual([]);
  });

  test('an element whose only generated-looking class is an old atom- name mints instead of selecting', async () => {
    await show({ id: 'n1', kind: 'element', name: 'h1', props: { class: { type: 'string', value: 'atom-k3m9p2' } } });
    await act(async () => { button().click(); });
    const minted = added[0] ?? '';
    expect(selected).toEqual([]);
    expect(added).toHaveLength(1);
    expect(minted).toMatch(/^\.ace-[a-z0-9]{8}$/);
    expect(isElementClass(minted.slice(1))).toBe(true);
  });

  test('a component instance cannot use it and the panel says why', async () => {
    await show({ id: 'n1', kind: 'component', name: 'Card' });
    expect(button().disabled).toBe(true);
    const reason = document.getElementById(button().getAttribute('aria-describedby') ?? '');
    expect(reason?.textContent).toMatch(/component/i);
  });

  test('the action is offered only with one element selected', async () => {
    useSelectionStore.setState({ selectedIds: ['n1', 'n2'] });
    await show({ id: 'n1', kind: 'element', name: 'h1' });
    expect(host.textContent).not.toContain('Style this element only');
  });

  test('the element badge is on the passing chip only', async () => {
    await show({ id: 'n1', kind: 'element', name: 'h1' }, [chip('.ace-8oo2erj1'), chip('.atom-k3m9p2'), chip('.card')]);
    const chips = [...host.querySelectorAll('.embed-editor_selector-chip')].map((el) => el.textContent);
    expect(chips).toEqual(['.ace-8oo2erj1 element', '.atom-k3m9p2', '.card']);
  });
});
