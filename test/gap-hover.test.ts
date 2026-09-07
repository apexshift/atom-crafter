// Pointing at the gap field lights the gaps.
// Ported from test/gap-hover.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import GapControl from '../src/style-panel/GapControl.js';
import { setHost } from '../src/style-panel/lib/host.js';
describe('gap-hover — pointing at the gap field lights the gaps', () => {
  test('hover through the code editor, hover + focus', async () => {
    (window as any).avb = {};

    let hover: any = null;
    const seen: any[] = [];
    setHost({
      nodes: [],
      selectedId: null,
      files: [],
      astroFiles: [],
      onSpacingHover: (h: any) => { hover = h; seen.push(h); },
    } as any);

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
    await act(async () => { root.render(React.createElement(GapControl as any, props)); });

    const field = document.querySelector('input.embed-editor_size-input') as HTMLInputElement | null;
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
    expect(hover != null, ['pointing at it asks for the bands', JSON.stringify(hover)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(hover?.sides?.join(',') === 'row,column', ['on both axes, since one field owns both', JSON.stringify(hover?.sides)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(hover?.labels?.row === '2rem', ['labelled with the value it holds', JSON.stringify(hover?.labels)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(hover?.kind === 'gap', ['and named as a gap, not a padding', hover?.kind].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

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
    expect(hover?.labels?.row === '3rem', ['typing relabels them as it goes', JSON.stringify(hover?.labels)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    root.unmount();
    host.remove();
  });
});
