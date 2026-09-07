// Pointing at the gap field lights the gaps.
// Ported from test/gap-hover.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import GapControl from '../src/style-panel/GapControl.js';
import { setHost } from '../src/style-panel/lib/host.js';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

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
    check('the gap field is there', field != null);
    check('and it reads the value that is set', field?.value === '2rem', field?.value);

    const wrap = field?.closest('.embed-editor_varconnect');
    check('the field wears the code editor', wrap != null && wrap.className.includes('is-token'), wrap?.className);

    const point = async (type: string, node: Element, related: EventTarget | null) => {
      await act(async () => {
        node.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, relatedTarget: related ?? null }));
      });
    };
    const editor = wrap?.querySelector('[contenteditable]') ?? wrap!;

    await point('mouseover', editor, document.body);
    check('pointing at it asks for the bands', hover != null, JSON.stringify(hover));
    check('on both axes, since one field owns both', hover?.sides?.join(',') === 'row,column', JSON.stringify(hover?.sides));
    check('labelled with the value it holds', hover?.labels?.row === '2rem', JSON.stringify(hover?.labels));
    check('and named as a gap, not a padding', hover?.kind === 'gap', hover?.kind);

    await point('mouseout', editor, document.body);
    check('taking the pointer away takes them down', hover === null, JSON.stringify(hover));

    await point('mouseover', editor, document.body);
    await act(async () => { field!.focus(); });
    check('clicking in while hovering keeps them up', hover != null);
    await point('mouseout', editor, document.body);
    check('and the pointer leaving does not take them from the caret', hover != null, JSON.stringify(hover));
    await act(async () => { field!.blur(); });
    check('only letting go of both does', hover === null, JSON.stringify(hover));

    await point('mouseover', editor, document.body);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(field, '3rem');
      field!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    check('typing relabels them as it goes', hover?.labels?.row === '3rem', JSON.stringify(hover?.labels));

    root.unmount();
    host.remove();
  });
});
