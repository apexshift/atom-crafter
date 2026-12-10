// Deciding when a value has outgrown its field.
// Ported from test/custom-value.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { CustomValue, isLong, doesNotFit, withBinding } from '../../electron-renderer/primitives/ui/CustomValueEditor.jsx';
import VariableConnect from '../../electron-renderer/features/style-panel/VariableConnect';
import { registerPopupLayer } from '../../electron-renderer/features/style-panel/lib/popup-layer';
describe('custom-value — deciding when a value has outgrown its field', () => {
  beforeAll(() => {
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => Object.assign(new DOMRect(), { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }) });
    Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) });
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
      expect(isLong('10px') === false, 'a short value is not long').toBe(true);
    });
    test('a normal one is not either', () => {
      expect(isLong('calc(100% - 20px)') === false, 'a normal one is not either').toBe(true);
    });
    test('a long expression is', () => {
      expect(isLong('clamp(1rem, calc(2vw + 1rem), 3.5rem) + more') === true, 'a long expression is').toBe(true);
    });
    test('anything with a line break is', () => {
      expect(isLong('a\nb') === true, 'anything with a line break is').toBe(true);
    });
    test('an empty value is not', () => {
      expect(isLong('') === false, 'an empty value is not').toBe(true);
    });
    test('and neither is undefined', () => {
      expect(isLong(undefined) === false, 'and neither is undefined').toBe(true);
    });
  });

  describe('measuring, which is the real test', () => {
    test('a value drawn wider than its field does not fit', () => {
      expect(doesNotFit(fieldWith(100, 240), 'short'), ['a value drawn wider than its field does not fit', 'measured overflow missed'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('one that fits, fits', () => {
      expect(!doesNotFit(fieldWith(240, 240), 'short'), 'one that fits, fits').toBe(true);
    });
    test('a hair over is still a fit', () => {
      expect(!doesNotFit(fieldWith(240, 241), 'short'), 'a hair over is still a fit').toBe(true);
    });
    test('two pixels over is not', () => {
      expect(doesNotFit(fieldWith(240, 242), 'short'), 'two pixels over is not').toBe(true);
    });
    test('an unlaid-out field falls back to counting', () => {
      expect(doesNotFit(fieldWith(0, 0), 'x'.repeat(40)), 'an unlaid-out field falls back to counting').toBe(true);
    });
    test('and still says short values fit', () => {
      expect(!doesNotFit(fieldWith(0, 0), '10px'), 'and still says short values fit').toBe(true);
    });
    test('the visible editor is the one measured', () => {
      const both = fieldWith(240, 240);
      const rich = document.createElement('div');
      rich.className = 'embed-editor_varconnect-editor';
      Object.defineProperty(rich, 'clientWidth', { value: 100 });
      Object.defineProperty(rich, 'scrollWidth', { value: 300 });
      both.insertBefore(rich, both.firstChild);
      expect(doesNotFit(both, 'short'), ['the visible editor is the one measured', 'measured the hidden input instead'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('a bare input is found as well', () => {
      expect(doesNotFit(fieldWith(100, 300, 'u-input'), 'short'), 'a bare input is found as well').toBe(true);
    });
    test('a container with no field falls back', () => {
      expect(doesNotFit(document.createElement('div'), 'x'.repeat(40)), 'a container with no field falls back').toBe(true);
    });
  });

  describe('picking a variable inside an expression', () => {
    test('a variable swap keeps the calc around it', () => {
      expect(withBinding('calc(var(--a) + 10px)', 'var(--b)') === 'calc(var(--b) + 10px)', ['a variable swap keeps the calc around it', withBinding('calc(var(--a) + 10px)', 'var(--b)')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('a value with no variable becomes the binding', () => {
      expect(withBinding('10px', 'var(--b)') === 'var(--b)', ['a value with no variable becomes the binding', withBinding('10px', 'var(--b)')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
    test('only the first reference is replaced', () => {
      expect(withBinding('calc(var(--a) + var(--c))', 'var(--b)') === 'calc(var(--b) + var(--c))', ['only the first reference is replaced', withBinding('calc(var(--a) + var(--c))', 'var(--b)')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
            registerLayer: registerPopupLayer,
            wrapField: (setDraft: (value: string) => void, field: React.ReactNode) =>
              React.createElement(VariableConnect, {
                className: 'is-multiline',
                code: true,
                onDraft: setDraft,
                onPick: (next: string) => setDraft(next),
                children: field,
              }),
            onSave: (v: string) => saved.push(v),
            onCancel: () => saved.push('CANCELLED'),
          })
        );
      });
      await settle();

      const rich = document.querySelector('.embed-editor_varconnect-editor');
      expect(!!rich, 'the box edits through the rich field').toBe(true);
      if (rich) {
        const chip = rich.querySelector('[data-chip]');
        expect(!!chip, ['the variable draws as a chip', rich.innerHTML.slice(0, 120)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        await act(async () => {
          if (rich instanceof HTMLElement) rich.focus();
          const findParen = (n: Node): Text | null => {
            if (n.nodeType === 3 && n.textContent?.includes(')')) return n instanceof Text ? n : null;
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
        expect(document.querySelector<HTMLTextAreaElement>('.var-custom-input')?.value === 'calc(2rem + var(--nav-height))', ['every keystroke reaches the value behind the field', document.querySelector<HTMLTextAreaElement>('.var-custom-input')?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        await act(async () => {
          document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        });
        await settle();
        expect(saved[0] === 'calc(2rem + var(--nav-height))', ['closing it saves what the rich field holds', JSON.stringify(saved)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }

      await act(async () => { root.unmount(); });
      host.remove();
    });
  });
});
