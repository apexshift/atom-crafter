// The field that draws a value's variables as chips.
// Ported from test/token-field.js — uses jsdom (provided by Vitest), no React.

import { buildTokenHtml, serializeTokens } from '../../electron-renderer/features/style-panel/VariableConnect.tsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const chip = (text: string, name: string) => ({ text, name, type: 'size' });
const PADDING = 'var(--space-1) var(--space-2)';
const chips = [chip('var(--space-1)', 'space-1'), chip('var(--space-2)', 'space-2')];

type Chip = { text: string; name: string; type: string };
const draw = (value: string, list: Chip[], code?: boolean) => {
  const host = document.createElement('div');
  host.innerHTML = buildTokenHtml(value, list, code);
  document.body.appendChild(host);
  return host;
};

describe('token-field — chips, and the space between them', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  describe('the space between two chips', () => {
    test('is an element', () => {
      const host = draw(PADDING, chips);
      const spaces = () => [...host.querySelectorAll('.embed-editor_varconnect-space')];
      expect(spaces().length === 1, ['the space between two chips is an element', host.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(spaces()[0]?.textContent === ' ', ['holding exactly the space', JSON.stringify(spaces()[0]?.textContent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(spaces()[0]?.previousElementSibling?.getAttribute('data-chip') === '1' &&
          spaces()[0]?.nextElementSibling?.getAttribute('data-chip') === '1', 'and sitting between them').toBe(true);
      expect(spaces()[0]?.firstChild?.nodeType === Node.TEXT_NODE, 'with a text node to put a caret in').toBe(true);
    });

    test('the value round-trips', () => {
      const host = draw(PADDING, chips);
      const back = (root: Element) => { if (!(root instanceof HTMLElement)) throw new Error('expected HTMLElement'); return serializeTokens(root, PADDING, PADDING); };
      expect(back(host) === PADDING, ['the value comes back as it went in', back(host)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('same with syntax colouring on', () => {
      const host = draw(PADDING, chips, true);
      expect(host.querySelectorAll('.embed-editor_varconnect-space').length === 1, ['the same with syntax colouring on', host.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const back = (root: Element) => { if (!(root instanceof HTMLElement)) throw new Error('expected HTMLElement'); return serializeTokens(root, PADDING, PADDING); };
      expect(back(host) === PADDING, ['and it still round-trips', back(host)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('runs that are NOT only whitespace are left alone', () => {
    test('a run with words in it is not wrapped', () => {
      const border = '1px solid var(--line)';
      const host = draw(border, [chip('var(--line)', 'line')]);
      expect(host.querySelectorAll('.embed-editor_varconnect-space').length === 0, ['a run with words in it is not wrapped', host.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(serializeTokens(host, border, border) === border, ['and that value round-trips too', serializeTokens(host, border, border)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('three chips get two gaps', () => {
      const inset = 'var(--a) var(--b) var(--c)';
      const host = draw(inset, [chip('var(--a)', 'a'), chip('var(--b)', 'b'), chip('var(--c)', 'c')]);
      expect(host.querySelectorAll('.embed-editor_varconnect-space').length === 2, ['every gap gets one', host.innerHTML].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(serializeTokens(host, inset, inset) === inset, ['and three chips still round-trip', serializeTokens(host, inset, inset)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('a lone chip', () => {
    test('is not given a space but keeps its caret slots', () => {
      const host = draw('var(--only)', [chip('var(--only)', 'only')]);
      expect(host.querySelectorAll('.embed-editor_varconnect-space').length === 0, 'a lone chip is not given a space').toBe(true);
      expect((host.textContent?.match(/​/g) || []).length === 2, ['but keeps its caret slots either side', JSON.stringify(host.textContent)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('CSS rule', () => {
    test('the space keeps its width against the field\'s nowrap', () => {
      const css = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'embed-editor.css'), 'utf8');
      const rule = css.slice(css.indexOf('.embed-editor_varconnect-space'));
      expect(/white-space:\s*pre/.test(rule.slice(0, rule.indexOf('}'))), ['the space keeps its width against the field\'s nowrap', rule.slice(0, rule.indexOf('}'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });
});
