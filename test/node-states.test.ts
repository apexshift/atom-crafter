// @vitest-environment jsdom
// Rows for elements that are on the page but taking no part in it.
// Ported from test/node-states.js

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import StructurePanel from '../src/panels/StructurePanel.jsx';
import { designHash, loadPreload } from './loadPreload.ts';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('node-states — hidden and inert on the page and in the tree', () => {
  test('the page reports what it computed', async () => {
    const marked = (p: string, html: string) => `<!--avb-s:${p}-->${html}<!--avb-e:${p}-->`;
    designHash();
    const sheet = document.createElement('style');
    sheet.textContent = `
         .gone { display: none }
         .inert { pointer-events: none }
       `;
    document.head.appendChild(sheet);
    document.body.innerHTML = `
        ${marked('0', '<section id="plain">visible</section>')}
        ${marked('1', '<div id="gone" class="gone">hidden</div>')}
        ${marked('2', '<img id="inert" class="inert" alt="">')}
        ${marked('3', '<p id="both" class="gone inert">both</p>')}
      `;
    const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
    (window.Element.prototype as any).getBoundingClientRect = function () {
      return { ...NO_BOX, width: 100, height: 20, right: 100, bottom: 20 };
    };
    (window.Range.prototype as any).getBoundingClientRect = () => ({ ...NO_BOX });

    const loaded = loadPreload(window);
    const sent = loaded.sent;
    await settle(60);

    loaded.post({ type: 'avb:track', paths: ['0'] });
    await settle(20);

    const states = sent.filter((m) => m.type === 'avb:node-states').pop();
    check('the page reports what it computed', !!states, JSON.stringify(sent.map((m) => m.type)));
    check('a display:none element is hidden', (states?.hidden || []).includes('1'), JSON.stringify(states));
    check('a pointer-events:none element is inert', (states?.inert || []).includes('2'), JSON.stringify(states));
    check('an element can be both', (states?.hidden || []).includes('3') && (states?.inert || []).includes('3'), JSON.stringify(states));
    check('and an ordinary one is neither', !(states?.hidden || []).includes('0') && !(states?.inert || []).includes('0'), JSON.stringify(states));

    sent.length = 0;
    const style = document.createElement('style');
    style.textContent = '#plain { pointer-events: none }';
    document.head.appendChild(style);
    loaded.post({ type: 'avb:track', paths: ['0'] });
    await settle(160);
    const after = sent.filter((m) => m.type === 'avb:node-states').pop();
    check(
      'a rule added later is picked up',
      (after?.inert || []).includes('0'),
      JSON.stringify(after)
    );
  });

  test('what the navigator draws', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);

    const el = (id: string) => ({ id, kind: 'element', name: 'div', props: {}, children: [] });
    const root = createRoot(host);
    await act(async () => {
      root.render(
        React.createElement(StructurePanel as any, {
          pageState: { editable: true, model: { nodes: [el('plain'), el('gone'), el('inert'), el('both')], imports: [] } },
          layouts: [],
          currentLayoutName: '',
          selectedId: null,
          emptyNodeIds: new Set(),
          hiddenNodeIds: new Set(['gone', 'both']),
          inertNodeIds: new Set(['inert', 'both']),
          onSelect: () => {},
          onDropComponent: () => {},
          onMoveNode: () => {},
          onRemoveNode: () => {},
          onCopyNode: () => {},
          onDuplicateNode: () => {},
          onPasteNode: () => {},
          onChangeLayout: () => {},
          onRawChange: () => {},
          onHoverNode: () => {},
          onOpenComponent: () => {},
          hasClipboard: false,
        })
      );
      await settle(20);
    });

    const marks = (id: string) => {
      const row = host.querySelector(`.structure-node[data-node-id="${id}"]`);
      return [...(row?.querySelectorAll('.node-empty [title]') || [])].map((s) => s.getAttribute('title'));
    };
    check('an ordinary row is unmarked', marks('plain').length === 0, marks('plain').join(' | '));
    check(
      'a hidden row says display: none',
      marks('gone').length === 1 && /display: none/.test(marks('gone')[0] || ''),
      marks('gone').join(' | ')
    );
    check(
      'an inert row says pointer-events: none',
      marks('inert').length === 1 && /pointer-events: none/.test(marks('inert')[0] || ''),
      marks('inert').join(' | ')
    );
    check('a row that is both carries both marks', marks('both').length === 2, marks('both').join(' | '));

    await act(async () => {
      root.render(
        React.createElement(StructurePanel as any, {
          pageState: { editable: true, model: { nodes: [el('plain')], imports: [] } },
          layouts: [], currentLayoutName: '', selectedId: null,
          emptyNodeIds: new Set(['plain']),
          hiddenNodeIds: new Set(['plain']),
          inertNodeIds: new Set(),
          onSelect: () => {}, onDropComponent: () => {}, onMoveNode: () => {}, onRemoveNode: () => {},
          onCopyNode: () => {}, onDuplicateNode: () => {}, onPasteNode: () => {}, onChangeLayout: () => {},
          onRawChange: () => {}, onHoverNode: () => {}, onOpenComponent: () => {}, hasClipboard: false,
        })
      );
      await settle(20);
    });
    check(
      'a node that rendered nothing says that, once',
      marks('plain').length === 1 && /Renders nothing/.test(marks('plain')[0] || ''),
      marks('plain').join(' | ')
    );

    await act(async () => { root.unmount(); });
  });
});
