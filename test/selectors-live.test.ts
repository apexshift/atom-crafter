// Removing a class updates the selectors panel on the spot.
// Ported from test/selectors-live.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { useRemovedClasses, withoutClasses } from '../src/style-panel/EmbedEditor.tsx';
import { setHost } from '../src/style-panel/lib/host.ts';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

function Probe() {
  const removed = useRemovedClasses();
  return React.createElement('div', { 'data-removed': [...removed].join(',') });
}

describe('selectors-live — snapshot pruning and removal tracking', () => {
  test('taking a class out of a snapshot, and which classes count as just-removed', async () => {
    const snap = {
      tag: 'div',
      webflowType: '',
      id: null,
      classes: ['card', 'is-active'],
      classList: ['card', 'is-active'],
      attributes: { class: 'card is-active' },
    };
    const pruned = withoutClasses(snap as any, new Set(['is-active']));
    check('the class is gone from the list', pruned!.classList.join(' ') === 'card', pruned!.classList.join(' '));
    check('and from the class attribute selectors read', pruned!.attributes.class === 'card', pruned!.attributes.class);
    check('the original is left alone', snap.classList.length === 2, `${snap.classList.length}`);
    check('hiding nothing returns the same object', withoutClasses(snap as any, new Set()) === snap);
    check('no snapshot stays no snapshot', withoutClasses(undefined, new Set(['x'])) === undefined);

    const node = { id: 'n1', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'card is-active' } } };
    setHost({ selectedId: 'n1', nodes: [node], renderedClasses: ['card', 'is-active'] });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    const hidden = () => (document.querySelector('[data-removed]') as HTMLElement).dataset.removed;

    await act(async () => { reactRoot.render(React.createElement(Probe)); });
    await settle();
    check('nothing is hidden to begin with', hidden() === '', hidden());

    node.props.class.value = 'card';
    setHost({ nodes: [{ ...node }] });
    await settle();
    check('a removed class is hidden at once', hidden() === 'is-active', hidden());

    setHost({ renderedClasses: ['card'] });
    await settle();
    check('and forgotten once the preview agrees', hidden() === '', hidden());

    node.props.class.value = 'card is-active';
    setHost({ nodes: [{ ...node }], renderedClasses: ['card', 'is-active'] });
    await settle();
    check('adding it back un-hides it', hidden() === '', hidden());

    node.props.class.value = 'card';
    setHost({ nodes: [{ ...node }] });
    await settle();
    check('still hidden on the element it was removed from', hidden() === 'is-active', hidden());
    setHost({ selectedId: 'n2', nodes: [{ ...node }, { id: 'n2', kind: 'element', name: 'p', props: {} }] });
    await settle();
    check('selecting another element carries nothing over', hidden() === '', hidden());

    await act(async () => { reactRoot.unmount(); });
    host.remove();
  });
});
