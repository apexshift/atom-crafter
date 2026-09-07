// Wrapping words in a <span> from the formatting bubble.
// Ported from test/rich-span.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import RichContent from '../src/ui/RichContent.jsx';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('rich-span — wrapping words in a span from the formatting bubble', () => {
  beforeAll(() => {
    Range.prototype.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: 10, height: 10, top: 0, left: 0, right: 10, bottom: 10 } as DOMRect);
    Range.prototype.getClientRects = () =>
      ({ length: 1, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
    Element.prototype.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: 200, height: 20, top: 0, left: 0, right: 200, bottom: 20 } as DOMRect);
  });

  test('wraps, and unwraps', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let emitted: any = null;
    const START = [{ kind: 'text', value: 'Human-centric strategies to cut through the noise' }];
    await act(async () => {
      root.render(React.createElement(RichContent as any, { nodes: START, onChange: (n: any) => { emitted = n; } }));
    });

    const field = host.querySelector('[contenteditable]') as HTMLElement | null;
    check('the field renders', !!field, host.innerHTML.slice(0, 160));
    check('with the text in it', field?.textContent === START[0].value, JSON.stringify(field?.textContent));

    const selectTail = async () => {
      field!.normalize();
      const textNode = [...field!.childNodes].find((n) => n.nodeType === 3 && n.textContent?.includes('through the noise'));
      if (!textNode) {
        check('the words are selectable at the top level', false, field!.innerHTML);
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
      check(
        'no button in the bubble is an emoji',
        emoji.length === 0,
        emoji.map((b) => `${b.getAttribute('title')}: ${b.textContent}`).join(', ')
      );
      const link = bubbleBtn('Link');
      check('the link button is there', !!link, buttons.map((b) => b.getAttribute('title')).join(', '));
      check('and it is drawn, not typed', !!link?.querySelector('svg'), link?.innerHTML);
    }

    const spanBtn = bubbleBtn('Wrap in a span');
    check('the bubble offers a span', !!spanBtn, [...host.querySelectorAll('.rich-bubble button')].map((b) => b.getAttribute('title')).join(' | ') || 'no bubble');
    const titles = [...host.querySelectorAll('.rich-bubble button')].map((b) => b.getAttribute('title'));
    check('beside the existing tools', ['Bold', 'Italic', 'Code'].every((t) => titles.includes(t)), JSON.stringify(titles));

    if (spanBtn) {
      await press(spanBtn);
      const el = field!.querySelector('span:not(.expr-chip)');
      check('pressing it wraps the selection', !!el, field!.innerHTML);
      check('around exactly the words chosen', el?.textContent === 'through the noise', JSON.stringify(el?.textContent));
      check('and with nothing on it — an empty span is the useful result', !!el && el.attributes.length === 0, el?.outerHTML);

      const spans = (emitted || []).filter((n: any) => n.kind === 'element' && n.name === 'span');
      check('the change reaches the model', spans.length === 1, JSON.stringify(emitted));
      check('carrying the words', spans[0]?.children?.[0]?.value === 'through the noise', JSON.stringify(spans[0]));
      check('and the text before it is untouched', (emitted || [])[0]?.value === 'Human-centric strategies to cut ', JSON.stringify((emitted || [])[0]));

      const again = bubbleBtn('Wrap in a span');
      check('the button is still there to press again', !!again);
      if (again) {
        await press(again);
        check('pressing it again unwraps', !field!.querySelector('span:not(.expr-chip)'), field!.innerHTML);
        check('and the words survive', field!.textContent === START[0].value, JSON.stringify(field!.textContent));
        const after = (emitted || []).filter((n: any) => n.kind === 'element' && n.name === 'span');
        check('with no span left in the model', after.length === 0, JSON.stringify(emitted));
      }
    }

    await selectTail();
    const codeBtn = bubbleBtn('Code');
    check('Code is still wired', !!codeBtn);
    if (codeBtn) {
      await press(codeBtn);
      check('Code still wraps', field!.querySelector('code')?.textContent === 'through the noise', field!.innerHTML);
      await press(bubbleBtn('Code')!);
      check('and now unwraps instead of nesting', !field!.querySelector('code'), field!.innerHTML);
      check('leaving the text whole', field!.textContent === START[0].value, JSON.stringify(field!.textContent));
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
      check('two presses in one tick still leave no code', field!.querySelectorAll('code').length === 0, field!.innerHTML);
      check('and the words still whole', field!.textContent === START[0].value, JSON.stringify(field!.textContent));
    }

    await act(async () => { root.unmount(); });
    host.remove();
  });
});
