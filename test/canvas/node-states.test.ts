// @vitest-environment jsdom
// Rows for elements that are on the page but taking no part in it.
// Ported from test/node-states.js

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import StructurePanel from '../../electron-renderer/features/structure/StructurePanel.jsx';
import { contentGeneratesBox } from '../../frame/pageReports.ts';
import { ALL_VIEW_MODE, CUSTOM_VIEW_MODE } from '../../electron-renderer/app/canvas/activeBreakpoint.ts';
import {
  acceptsGenerationReport,
  askGeneration,
  generationQuestionKey,
  isEnteringAll,
} from '../../electron-renderer/app/canvas/generationReport.ts';
import type { CanvasCommand } from '../loadPreload.ts';
import { designHash, loadPreload } from '../loadPreload.ts';
import { bp } from '../helpers/breakpoints.ts';
type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('node-states — hidden and inert on the page and in the tree', () => {
  test('the page reports what it computed', async () => {
    const marked = (p: string, html: string) => `<!--atom-start:${p}-->${html}<!--atom-end:${p}-->`;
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

  test('a generated ::before or ::after is reported, and none or normal is not', async () => {
    // jsdom does not implement getComputedStyle for a pseudo-element. The
    // preview does: this stub answers content from the test stylesheet so the
    // report can be told apart from a box that is not generated.
    const native = window.getComputedStyle.bind(window);
    window.getComputedStyle = ((elt: Element, pseudoElt?: string | null) => {
      if (!pseudoElt) return native(elt);
      const name = pseudoElt.replace(/^::?/, '');
      let content = 'none';
      for (const sheet of [...document.styleSheets]) {
        let rules: CSSRuleList;
        try { rules = sheet.cssRules; } catch { continue; }
        for (const rule of [...rules]) {
          if (!(rule instanceof CSSStyleRule)) continue;
          const sel = rule.selectorText;
          if (!sel.includes(`::${name}`) && !sel.includes(`:${name}`)) continue;
          if (elt.id && sel.includes(`#${elt.id}`)) {
            content = rule.style.getPropertyValue('content') || 'none';
          }
        }
      }
      return { content, getPropertyValue: (prop: string) => (prop === 'content' ? content : '') } as CSSStyleDeclaration;
    }) as typeof window.getComputedStyle;

    const marked = (p: string, html: string) => `<!--atom-start:${p}-->${html}<!--atom-end:${p}-->`;
    designHash();
    const sheet = document.createElement('style');
    sheet.textContent = `
      #gen-box::before { content: ""; }
      #gen-box::after { content: "x"; }
      #gen-quiet::before { content: none; }
      #gen-initial::before { content: normal; }
      #gen-img::before { content: url(a.png); }
    `;
    document.head.appendChild(sheet);
    document.body.innerHTML = `
      ${marked('0', '<div id="gen-box"></div>')}
      ${marked('1', '<div id="gen-quiet"></div>')}
      ${marked('2', '<div id="gen-initial"></div>')}
      ${marked('3', '<div id="gen-img"></div>')}
    `;
    const loaded = loadPreload(window);
    await settle(60);
    loaded.post({ type: 'atom:track', paths: ['0'] });
    await settle(40);
    const states = loaded.sent.filter((m) => m.type === 'atom:node-states').pop();
    const before = (states?.before || []) as string[];
    const after = (states?.after || []) as string[];
    expect(before.includes('0'), ['an empty content still generates ::before', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(after.includes('0'), ['a text content generates ::after', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!before.includes('1') && !after.includes('1'), ['content none is not a box', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!before.includes('2'), ['content normal is not a box', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(before.includes('3'), ['an image generates a box', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(contentGeneratesBox('counter(n)') && contentGeneratesBox('attr(title)') && contentGeneratesBox('""')).toBe(true);
    expect(contentGeneratesBox('none') || contentGeneratesBox('normal') || contentGeneratesBox('')).toBe(false);
  });

  test('a pseudo layer is reported only for exactly one top-level element', async () => {
    const native = window.getComputedStyle.bind(window);
    // jsdom does not implement getComputedStyle for a pseudo-element.
    // eslint-disable-next-line local/no-unvalidated-assertion -- test double for the missing CSSOM pseudo read
    window.getComputedStyle = ((elt: Element, pseudoElt?: string | null) => {
      if (!pseudoElt) return native(elt);
      const name = pseudoElt.replace(/^::?/, '');
      let content = 'none';
      for (const sheet of [...document.styleSheets]) {
        let rules: CSSRuleList;
        try { rules = sheet.cssRules; } catch { continue; }
        for (const rule of [...rules]) {
          if (!(rule instanceof CSSStyleRule)) continue;
          if (!rule.selectorText.includes(`::${name}`) && !rule.selectorText.includes(`:${name}`)) continue;
          if (elt.id && rule.selectorText.includes(`#${elt.id}`)) {
            content = rule.style.getPropertyValue('content') || 'none';
          }
        }
      }
      // eslint-disable-next-line local/no-unvalidated-assertion -- same double, only `content` is read
      return { content, getPropertyValue: (prop: string) => (prop === 'content' ? content : '') } as CSSStyleDeclaration;
    }) as typeof window.getComputedStyle;

    const marked = (p: string, html: string) => `<!--atom-start:${p}-->${html}<!--atom-end:${p}-->`;
    designHash();
    const sheet = document.createElement('style');
    sheet.textContent = `
      #one::before { content: "a"; }
      #two-a::before { content: "b"; }
      #stand-in::before { content: "c"; }
      #slotted::before { content: "d"; }
      #slotted-copy::before { content: "d"; }
      #inner::before { content: "e"; }
    `;
    document.head.appendChild(sheet);
    document.body.innerHTML = [
      marked('one', '<div id="one"></div>'),
      marked('two', '<div id="two-a"></div><div id="two-b"></div>'),
      marked('empty', ''),
      '<div id="stand-in" data-atom-path="empty.0"></div>',
      '<div id="slotted" data-atom-path="slotted"></div>',
      '<div id="slotted-copy" data-atom-path="slotted"></div>',
      marked('open', `${marked('open.0', '<div id="inner"></div>')}<span id="sib"></span>`),
    ].join('');
    const loaded = loadPreload(window);
    try {
      await settle(60);
      loaded.post({ type: 'atom:track', paths: ['one'], scope: '', focus: '', focusOcc: 0 });
      await settle(40);
      const states = loaded.sent.filter((m) => m.type === 'atom:node-states').pop();
      const before = Array.isArray(states?.before) ? states.before.filter((p) => typeof p === 'string') : [];
      expect(before.includes('one'), ['one top-level element is the component root', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(before.includes('two'), ['two sibling roots are not one box', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(false);
      expect(before.includes('empty'), ['an empty run does not borrow the descendant', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(false);
      expect(before.includes('slotted'), ['a slotted element is its own root', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(before.includes('open'), ['the open file root is two siblings', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(false);
      expect(before.includes('open.0'), ['an inner element keeps its own box', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    } finally {
      window.getComputedStyle = native;
    }
  });

  test('while All is showing, the caller asks the base-width frame', async () => {
    // The document under test is the base-width frame. The design iframe that
    // was open before All, and a sibling All frame, are other windows — this
    // case does not mount them.
    const marked = (p: string, html: string) => `<!--atom-start:${p}-->${html}<!--atom-end:${p}-->`;
    designHash();
    document.body.innerHTML = marked('0', '<div id="base-only"></div>');
    const loaded = loadPreload(window);
    const designPosts: unknown[] = [];
    const design = { postMessage(message: unknown) { designPosts.push(message); } };
    const siblingPosts: unknown[] = [];
    const sibling = { postMessage(message: unknown) { siblingPosts.push(message); } };
    const question = { paths: ['0'], scope: '', focus: '', focusOcc: 0 };
    const trackCommand = (data: unknown): CanvasCommand | null => {
      if (typeof data !== 'object' || data === null || !('type' in data) || data.type !== 'atom:track') return null;
      const paths = 'paths' in data && Array.isArray(data.paths) ? data.paths.filter((p) => typeof p === 'string') : [];
      const scope = 'scope' in data && typeof data.scope === 'string' ? data.scope : '';
      const focus = 'focus' in data && typeof data.focus === 'string' ? data.focus : '';
      const focusOcc = 'focusOcc' in data && typeof data.focusOcc === 'number' ? data.focusOcc : 0;
      return { type: 'atom:track', paths, scope, focus, focusOcc };
    };
    const asked = vi.spyOn(window, 'postMessage').mockImplementation((data: unknown) => {
      const command = trackCommand(data);
      if (command) loaded.post(command);
    });

    try {
      const frame = askGeneration(ALL_VIEW_MODE, design, window, question);
      expect(frame).toBe(window);
      expect(designPosts).toEqual([]);
      expect(siblingPosts).toEqual([]);
      await settle(40);
      const states = loaded.sent.filter((m) => m.type === 'atom:node-states').pop();
      expect(states?.question, ['the asked document reports the question it was given', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(generationQuestionKey(question));

      const again = { ...question, focusOcc: 1 };
      askGeneration(ALL_VIEW_MODE, design, window, again);
      await settle(40);
      const next = loaded.sent.filter((m) => m.type === 'atom:node-states').pop();
      expect(next?.question, ['a new ask is reported even when the lists have not changed', JSON.stringify(next)].filter((x) => x != null && x !== '').join('\n    ')).toBe(generationQuestionKey(again));

      expect(acceptsGenerationReport(ALL_VIEW_MODE, window, design, window)).toBe(true);
      expect(acceptsGenerationReport(ALL_VIEW_MODE, design, design, window)).toBe(false);
      expect(acceptsGenerationReport(ALL_VIEW_MODE, sibling, design, window)).toBe(false);

      asked.mockClear();
      askGeneration(bp('tablet'), design, window, question);
      askGeneration(CUSTOM_VIEW_MODE, design, window, question);
      expect(designPosts).toHaveLength(2);
      expect(asked).not.toHaveBeenCalled();
      expect(acceptsGenerationReport(bp('tablet'), design, design, window)).toBe(true);
      expect(acceptsGenerationReport(CUSTOM_VIEW_MODE, design, design, window)).toBe(true);
      expect(acceptsGenerationReport(bp('tablet'), window, design, window)).toBe(false);

      expect(isEnteringAll(bp('tablet'), ALL_VIEW_MODE)).toBe(true);
      expect(isEnteringAll(CUSTOM_VIEW_MODE, ALL_VIEW_MODE)).toBe(true);
      expect(isEnteringAll(ALL_VIEW_MODE, ALL_VIEW_MODE)).toBe(false);
      expect(isEnteringAll(bp('tablet'), bp('desktop'))).toBe(false);
    } finally {
      asked.mockRestore();
    }
  });

  test('what the structure draws', async () => {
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
