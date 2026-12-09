// Removing a class updates the selectors panel on the spot.
// Ported from test/selectors-live.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { useRemovedClasses, withoutClasses } from '../../electron-renderer/features/style-panel/useClassSync.ts';
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts';
import type { ElementSnapshot } from '../../electron-renderer/features/style-panel/lib/types.ts';
function Probe() {
  const removed = useRemovedClasses();
  return React.createElement('div', { 'data-removed': [...removed].join(',') });
}

describe('selectors-live — snapshot pruning and removal tracking', () => {
  test('taking a class out of a snapshot, and which classes count as just-removed', async () => {
    const snap: ElementSnapshot = {
      tag: 'div',
      hostKind: '',
      id: null,
      classes: ['card', 'is-active'],
      classList: ['card', 'is-active'],
      attributes: { class: 'card is-active' },
    };
    const pruned = withoutClasses(snap, new Set(['is-active']));
    expect(pruned!.classList.join(' ') === 'card', ['the class is gone from the list', pruned!.classList.join(' ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(pruned!.attributes.class === 'card', ['and from the class attribute selectors read', pruned!.attributes.class].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(snap.classList.length === 2, ['the original is left alone', `${snap.classList.length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(withoutClasses(snap, new Set()) === snap, 'hiding nothing returns the same object').toBe(true);
    expect(withoutClasses(undefined, new Set(['x'])) === undefined, 'no snapshot stays no snapshot').toBe(true);

    const node = { id: 'n1', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'card is-active' } } };
    useStyleStore.getState().setHostData({ selectedId: 'n1', nodes: [node], renderedClasses: ['card', 'is-active'] });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    const hidden = () => document.querySelector<HTMLElement>('[data-removed]')!.dataset.removed;

    await act(async () => { reactRoot.render(React.createElement(Probe)); });
    await settle();
    expect(hidden() === '', ['nothing is hidden to begin with', hidden()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    node.props.class.value = 'card';
    useStyleStore.getState().setHostData({ nodes: [{ ...node }] });
    await settle();
    expect(hidden() === 'is-active', ['a removed class is hidden at once', hidden()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    useStyleStore.getState().setHostData({ renderedClasses: ['card'] });
    await settle();
    expect(hidden() === '', ['and forgotten once the preview agrees', hidden()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    node.props.class.value = 'card is-active';
    useStyleStore.getState().setHostData({ nodes: [{ ...node }], renderedClasses: ['card', 'is-active'] });
    await settle();
    expect(hidden() === '', ['adding it back un-hides it', hidden()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    node.props.class.value = 'card';
    useStyleStore.getState().setHostData({ nodes: [{ ...node }] });
    await settle();
    expect(hidden() === 'is-active', ['still hidden on the element it was removed from', hidden()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    useStyleStore.getState().setHostData({ selectedId: 'n2', nodes: [{ ...node }, { id: 'n2', kind: 'element', name: 'p', props: {} }] });
    await settle();
    expect(hidden() === '', ['selecting another element carries nothing over', hidden()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { reactRoot.unmount(); });
    host.remove();
  });
});
