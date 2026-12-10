// Wrapping words in a <span> from the formatting bubble.
// Ported from test/rich-span.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import RichContent from '../../electron-renderer/primitives/ui/RichContent.jsx';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (C == null) throw new Error('expected component'); if (typeof C !== 'function' && typeof C !== 'object') throw new Error('expected component'); return C as LooseComponent; }
describe('rich-span — wrapping words in a span from the formatting bubble', () => {
  beforeAll(() => {
    Range.prototype.getBoundingClientRect = () => {
      const r: DOMRect = { x: 0, y: 0, width: 10, height: 10, left: 0, top: 0, right: 10, bottom: 10, toJSON: () => ({}) };
      return r;
    };
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value(): DOMRectList {
        const result: unknown = { length: 1, item: () => null, [Symbol.iterator]: function* () {} };
        if (typeof result !== 'object') throw new Error('expected object');
        if (result === null) throw new Error('expected non-null');
        return result as DOMRectList;
      },
    });
    Element.prototype.getBoundingClientRect = function (this: Element) {
      return Object.assign(new DOMRect(), { x: 0, y: 0, width: 200, height: 20, top: 0, left: 0, right: 200, bottom: 20 });
    };
  });

  test('wraps, and unwraps', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    type RichNode = { kind: string; value?: string; name?: string; children?: RichNode[] };
    let emitted: RichNode[] | null = null;
    const START = [{ kind: 'text', value: 'Human-centric strategies to cut through the noise' }];
    await act(async () => {
      root.render(React.createElement(asLoose(RichContent), { nodes: START, onChange: (n: RichNode[]) => { emitted = n; } }));
    });

    const field = host.querySelector<HTMLElement>('[contenteditable]');
    expect(!!field, ['the field renders', host.innerHTML.slice(0, 160)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(field?.textContent === START[0].value, ['with the text in it', JSON.stringify(field?.textContent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const selectTail = async () => {
      field!.normalize();
      const textNode = [...field!.childNodes].find((n) => n.nodeType === 3 && n.textContent?.includes('through the noise'));
      if (!textNode) {
        expect(false, ['the words are selectable at the top level', field!.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        return false;
      }
      const at = textNode.textContent!.indexOf('through the noise');
      const range = document.createRange();
      range.setStart(textNode, at);
      range.setEnd(textNode, at + 'through the noise'.length);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      await act(async () => {
        field!.dispatchEvent(new Event('mouseup', { bubbles: true }));
        document.dispatchEvent(new Event('selectionchange'));
      });
      return true;
    };
    await selectTail();

    const bubbleBtn = (title: string) =>
      [...host.querySelectorAll('.rich-bubble button')].find((b) => b.getAttribute('title') === title);
    const press = async (btn: Element) => {
      await act(async () => {
        btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
    };

    {
      const buttons = [...host.querySelectorAll('.rich-bubble button')];
      const emoji = buttons.filter((b) => /\p{Extended_Pictographic}/u.test(b.textContent || ''));
      expect(emoji.length === 0, ['no button in the bubble is an emoji', emoji.map((b) => `${b.getAttribute('title')}: ${b.textContent}`).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const link = bubbleBtn('Link');
      expect(!!link, ['the link button is there', buttons.map((b) => b.getAttribute('title')).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!!link?.querySelector('svg'), ['and it is drawn, not typed', link?.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    const spanBtn = bubbleBtn('Wrap in a span');
    expect(!!spanBtn, ['the bubble offers a span', [...host.querySelectorAll('.rich-bubble button')].map((b) => b.getAttribute('title')).join(' | ') || 'no bubble'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const titles = [...host.querySelectorAll('.rich-bubble button')].map((b) => b.getAttribute('title'));
    expect(['Bold', 'Italic', 'Code'].every((t) => titles.includes(t)), ['beside the existing tools', JSON.stringify(titles)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    if (spanBtn) {
      await press(spanBtn);
      const el = field!.querySelector('span:not(.expr-chip)');
      expect(!!el, ['pressing it wraps the selection', field!.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(el?.textContent === 'through the noise', ['around exactly the words chosen', JSON.stringify(el?.textContent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!!el && el.attributes.length === 0, ['and with nothing on it — an empty span is the useful result', el?.outerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const spans: RichNode[] = (emitted || []).filter((n: RichNode) => n.kind === 'element' && n.name === 'span');
      expect(spans.length === 1, ['the change reaches the model', JSON.stringify(emitted)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(spans[0]?.children?.[0]?.value === 'through the noise', ['carrying the words', JSON.stringify(spans[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const emittedNodes: RichNode[] = emitted || [];
      expect(emittedNodes[0]?.value === 'Human-centric strategies to cut ', ['and the text before it is untouched', JSON.stringify(emittedNodes[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const again = bubbleBtn('Wrap in a span');
      expect(!!again, 'the button is still there to press again').toBe(true);
      if (again) {
        await press(again);
        expect(!field!.querySelector('span:not(.expr-chip)'), ['pressing it again unwraps', field!.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        expect(field!.textContent === START[0].value, ['and the words survive', JSON.stringify(field!.textContent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        const after = (emitted || []).filter((n: RichNode) => n.kind === 'element' && n.name === 'span');
        expect(after.length === 0, ['with no span left in the model', JSON.stringify(emitted)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    }

    await selectTail();
    const codeBtn = bubbleBtn('Code');
    expect(!!codeBtn, 'Code is still wired').toBe(true);
    if (codeBtn) {
      await press(codeBtn);
      expect(field!.querySelector('code')?.textContent === 'through the noise', ['Code still wraps', field!.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await press(bubbleBtn('Code')!);
      expect(!field!.querySelector('code'), ['and now unwraps instead of nesting', field!.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(field!.textContent === START[0].value, ['leaving the text whole', JSON.stringify(field!.textContent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    await selectTail();
    if (bubbleBtn('Code')) {
      const fire = () => {
        const b = bubbleBtn('Code')!;
        b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        b.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      };
      await act(async () => {
        fire();
        fire();
      });
      expect(field!.querySelectorAll('code').length === 0, ['two presses in one tick still leave no code', field!.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(field!.textContent === START[0].value, ['and the words still whole', JSON.stringify(field!.textContent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    await act(async () => { root.unmount(); });
    host.remove();
  });
});
