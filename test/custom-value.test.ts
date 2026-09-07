// Deciding when a value has outgrown its field.
// Ported from test/custom-value.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { CustomValue, isLong, doesNotFit, withBinding } from '../src/ui/CustomValueEditor.jsx';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('custom-value — deciding when a value has outgrown its field', () => {
  beforeAll(() => {
    Range.prototype.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 } as DOMRect);
    Range.prototype.getClientRects = () =>
      ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
  });

  const fieldWith = (clientWidth: number, scrollWidth: number, cls = 'var-input') => {
    const wrap = document.createElement('div');
    const input = document.createElement('input');
    input.className = cls;
    Object.defineProperty(input, 'clientWidth', { value: clientWidth });
    Object.defineProperty(input, 'scrollWidth', { value: scrollWidth });
    wrap.appendChild(input);
    return wrap;
  };

  describe('counting characters, for when nothing can be measured', () => {
    test('a short value is not long', () => {
      check('a short value is not long', isLong('10px') === false);
    });
    test('a normal one is not either', () => {
      check('a normal one is not either', isLong('calc(100% - 20px)') === false);
    });
    test('a long expression is', () => {
      check('a long expression is', isLong('clamp(1rem, calc(2vw + 1rem), 3.5rem) + more') === true);
    });
    test('anything with a line break is', () => {
      check('anything with a line break is', isLong('a\nb') === true);
    });
    test('an empty value is not', () => {
      check('an empty value is not', isLong('') === false);
    });
    test('and neither is undefined', () => {
      check('and neither is undefined', isLong(undefined) === false);
    });
  });

  describe('measuring, which is the real test', () => {
    test('a value drawn wider than its field does not fit', () => {
      check('a value drawn wider than its field does not fit', doesNotFit(fieldWith(100, 240), 'short'), 'measured overflow missed');
    });
    test('one that fits, fits', () => {
      check('one that fits, fits', !doesNotFit(fieldWith(240, 240), 'short'));
    });
    test('a hair over is still a fit', () => {
      check('a hair over is still a fit', !doesNotFit(fieldWith(240, 241), 'short'));
    });
    test('two pixels over is not', () => {
      check('two pixels over is not', doesNotFit(fieldWith(240, 242), 'short'));
    });
    test('an unlaid-out field falls back to counting', () => {
      check('an unlaid-out field falls back to counting', doesNotFit(fieldWith(0, 0), 'x'.repeat(40)));
    });
    test('and still says short values fit', () => {
      check('and still says short values fit', !doesNotFit(fieldWith(0, 0), '10px'));
    });
    test('the visible editor is the one measured', () => {
      const both = fieldWith(240, 240);
      const rich = document.createElement('div');
      rich.className = 'embed-editor_varconnect-editor';
      Object.defineProperty(rich, 'clientWidth', { value: 100 });
      Object.defineProperty(rich, 'scrollWidth', { value: 300 });
      both.insertBefore(rich, both.firstChild);
      check('the visible editor is the one measured', doesNotFit(both, 'short'), 'measured the hidden input instead');
    });
    test('a bare input is found as well', () => {
      check('a bare input is found as well', doesNotFit(fieldWith(100, 300, 'u-input'), 'short'));
    });
    test('a container with no field falls back', () => {
      check('a container with no field falls back', doesNotFit(document.createElement('div'), 'x'.repeat(40)));
    });
  });

  describe('picking a variable inside an expression', () => {
    test('a variable swap keeps the calc around it', () => {
      check(
        'a variable swap keeps the calc around it',
        withBinding('calc(var(--a) + 10px)', 'var(--b)') === 'calc(var(--b) + 10px)',
        withBinding('calc(var(--a) + 10px)', 'var(--b)')
      );
    });
    test('a value with no variable becomes the binding', () => {
      check(
        'a value with no variable becomes the binding',
        withBinding('10px', 'var(--b)') === 'var(--b)',
        withBinding('10px', 'var(--b)')
      );
    });
    test('only the first reference is replaced', () => {
      check(
        'only the first reference is replaced',
        withBinding('calc(var(--a) + var(--c))', 'var(--b)') === 'calc(var(--b) + var(--c))',
        withBinding('calc(var(--a) + var(--c))', 'var(--b)')
      );
    });
  });

  describe('what the box saves', () => {
    test('closing it saves what the rich field holds', async () => {
      const saved: string[] = [];
      const host = document.createElement('div');
      document.body.appendChild(host);
      const root = createRoot(host);
      const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });

      await act(async () => {
        root.render(
          React.createElement(CustomValue, {
            value: 'calc(2rem + )var(--nav-height)',
            label: 'width',
            anchor: { left: 10, top: 10, bottom: 40, right: 200, width: 190, height: 30 },
            onSave: (v: string) => saved.push(v),
            onCancel: () => saved.push('CANCELLED'),
          })
        );
      });
      await settle();

      const rich = document.querySelector('.embed-editor_varconnect-editor');
      check('the box edits through the rich field', !!rich);
      if (rich) {
        const chip = rich.querySelector('[data-chip]');
        check('the variable draws as a chip', !!chip, rich.innerHTML.slice(0, 120));
        await act(async () => {
          (rich as HTMLElement).focus();
          const findParen = (n: Node): Text | null => {
            if (n.nodeType === 3 && n.textContent?.includes(')')) return n as Text;
            for (const c of n.childNodes) {
              const found = findParen(c);
              if (found) return found;
            }
            return null;
          };
          const textNode = findParen(rich);
          textNode!.textContent = textNode!.textContent!.replace(')', '');
          rich.appendChild(document.createTextNode(')'));
          rich.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await settle();
        check(
          'every keystroke reaches the value behind the field',
          (document.querySelector('.var-custom-input') as HTMLTextAreaElement | null)?.value === 'calc(2rem + var(--nav-height))',
          (document.querySelector('.var-custom-input') as HTMLTextAreaElement | null)?.value
        );
        await act(async () => {
          document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        });
        await settle();
        check(
          'closing it saves what the rich field holds',
          saved[0] === 'calc(2rem + var(--nav-height))',
          JSON.stringify(saved)
        );
      }

      await act(async () => { root.unmount(); });
      host.remove();
    });
  });
});
