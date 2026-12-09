// Pointing at the gap field lights the gaps.
// Ported from test/gap-hover.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import GapControl from '../../electron-renderer/features/style-panel/GapControl.js';
import { HostReaderContext } from '../../electron-renderer/features/style-panel/styleStoreReader';
import { fakeHostReader } from '../helpers/fakeHostReader';

function asLoose(c: unknown): React.ComponentType<Record<string, unknown>> {
  if (typeof c !== 'function') throw new Error('expected component');
  return c as React.ComponentType<Record<string, unknown>>;
}

describe('gap-hover — pointing at the gap field lights the gaps', () => {
  test('hover through the code editor, hover + focus', async () => {
    vi.stubGlobal('bridge', {});

    let hover: unknown = null;
    const seen: unknown[] = [];
    const reader = fakeHostReader({
      onSpacingHover: (h: unknown) => { hover = h; seen.push(h); },
    });

    const resolved = {
      source: 'selected',
      selectedValue: { value: '2rem', important: false },
      winner: { value: '2rem', important: false },
      contributors: [],
    };
    const props = {
      show: true,
      read: (prop: string) => (prop === 'gap' ? resolved : undefined),
      busy: false,
      setProp: () => {},
      clearProp: () => {},
      liveSetProp: () => {},
      onProvenance: () => {},
      onSelectSelector: () => {},
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(React.createElement(HostReaderContext.Provider, { value: reader }, React.createElement(asLoose(GapControl), props))); });

    const field = document.querySelector<HTMLInputElement>('input.embed-editor_size-input');
    expect(field != null, 'the gap field is there').toBe(true);
    expect(field?.value === '2rem', ['and it reads the value that is set', field?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const wrap = field?.closest('.embed-editor_varconnect');
    expect(wrap != null && wrap.className.includes('is-token'), ['the field wears the code editor', wrap?.className].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const point = async (type: string, node: Element, related: EventTarget | null) => {
      await act(async () => {
        node.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, relatedTarget: related ?? null }));
      });
    };
    const editor = wrap?.querySelector('[contenteditable]') ?? wrap!;

    await point('mouseover', editor, document.body);
    type HoverObj = { sides?: string[]; labels?: Record<string, string>; kind?: string };
    const hv = () => typeof hover === 'object' && hover !== null ? hover as HoverObj : null;
    expect(hover != null, ['pointing at it asks for the bands', JSON.stringify(hover)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(hv()?.sides?.join(',') === 'row,column', ['on both axes, since one field owns both', JSON.stringify(hv()?.sides)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(hv()?.labels?.row === '2rem', ['labelled with the value it holds', JSON.stringify(hv()?.labels)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(hv()?.kind === 'gap', ['and named as a gap, not a padding', hv()?.kind].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await point('mouseout', editor, document.body);
    expect(hover === null, ['taking the pointer away takes them down', JSON.stringify(hover)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await point('mouseover', editor, document.body);
    await act(async () => { field!.focus(); });
    expect(hover != null, 'clicking in while hovering keeps them up').toBe(true);
    await point('mouseout', editor, document.body);
    expect(hover != null, ['and the pointer leaving does not take them from the caret', JSON.stringify(hover)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { field!.blur(); });
    expect(hover === null, ['only letting go of both does', JSON.stringify(hover)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await point('mouseover', editor, document.body);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(field, '3rem');
      field!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(hv()?.labels?.row === '3rem', ['typing relabels them as it goes', JSON.stringify(hv()?.labels)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    root.unmount();
    host.remove();
    vi.unstubAllGlobals();
  });
});
