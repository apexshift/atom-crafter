// @vitest-environment jsdom
// Rows for elements that are on the page but taking no part in it.
// Ported from test/node-states.js

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import StructurePanel from '../src/panels/StructurePanel.jsx';
import { designHash, loadPreload } from './loadPreload.ts';
type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('node-states — hidden and inert on the page and in the tree', () => {
  test('the page reports what it computed', async () => {
    const marked = (p: string, html: string) => `<!--atom-s:${p}-->${html}<!--atom-e:${p}-->`;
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
    Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', { configurable: true, value: function () {
      return { ...NO_BOX, width: 100, height: 20, right: 100, bottom: 20 };
    } });
    Object.defineProperty(window.Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => ({ ...NO_BOX }) });

    const loaded = loadPreload(window);
    const sent = loaded.sent;
    await settle(60);

    loaded.post({ type: 'atom:track', paths: ['0'] });
    await settle(20);

    const states = sent.filter((m) => m.type === 'atom:node-states').pop();
    expect(!!states, ['the page reports what it computed', JSON.stringify(sent.map((m) => m.type))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((states?.hidden || []).includes('1'), ['a display:none element is hidden', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((states?.inert || []).includes('2'), ['a pointer-events:none element is inert', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((states?.hidden || []).includes('3') && (states?.inert || []).includes('3'), ['an element can be both', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!(states?.hidden || []).includes('0') && !(states?.inert || []).includes('0'), ['and an ordinary one is neither', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    sent.length = 0;
    const style = document.createElement('style');
    style.textContent = '#plain { pointer-events: none }';
    document.head.appendChild(style);
    loaded.post({ type: 'atom:track', paths: ['0'] });
    await settle(160);
    const after = sent.filter((m) => m.type === 'atom:node-states').pop();
    expect((after?.inert || []).includes('0'), ['a rule added later is picked up', JSON.stringify(after)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what the navigator draws', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);

    const el = (id: string) => ({ id, kind: 'element', name: 'div', props: {}, children: [] });
    const root = createRoot(host);
    await act(async () => {
      root.render(
        React.createElement(asLoose(StructurePanel), {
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
    expect(marks('plain').length === 0, ['an ordinary row is unmarked', marks('plain').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(marks('gone').length === 1 && /display: none/.test(marks('gone')[0] || ''), ['a hidden row says display: none', marks('gone').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(marks('inert').length === 1 && /pointer-events: none/.test(marks('inert')[0] || ''), ['an inert row says pointer-events: none', marks('inert').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(marks('both').length === 2, ['a row that is both carries both marks', marks('both').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => {
      root.render(
        React.createElement(asLoose(StructurePanel), {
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
    expect(marks('plain').length === 1 && /Renders nothing/.test(marks('plain')[0] || ''), ['a node that rendered nothing says that, once', marks('plain').join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => { root.unmount(); });
  });
});
