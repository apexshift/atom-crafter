// The field that draws a value's variables as chips.
// Ported from test/token-field.js — uses jsdom (provided by Vitest), no React.

import { buildTokenHtml, serializeTokens } from '../src/style-panel/VariableConnect.tsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const chip = (text: string, name: string) => ({ text, name, type: 'size' });
const PADDING = 'var(--space-1) var(--space-2)';
const chips = [chip('var(--space-1)', 'space-1'), chip('var(--space-2)', 'space-2')];

const draw = (value: string, list: any[], code?: boolean) => {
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
      check('the space between two chips is an element', spaces().length === 1, host.innerHTML);
      check('holding exactly the space', spaces()[0]?.textContent === ' ', JSON.stringify(spaces()[0]?.textContent));
      check(
        'and sitting between them',
        spaces()[0]?.previousElementSibling?.getAttribute('data-chip') === '1' &&
          spaces()[0]?.nextElementSibling?.getAttribute('data-chip') === '1'
      );
      check(
        'with a text node to put a caret in',
        spaces()[0]?.firstChild?.nodeType === Node.TEXT_NODE
      );
    });

    test('the value round-trips', () => {
      const host = draw(PADDING, chips);
      const back = (root: Element) => serializeTokens(root, PADDING, PADDING);
      check('the value comes back as it went in', back(host) === PADDING, back(host));
    });

    test('same with syntax colouring on', () => {
      const host = draw(PADDING, chips, true);
      check('the same with syntax colouring on', host.querySelectorAll('.embed-editor_varconnect-space').length === 1, host.innerHTML);
      const back = (root: Element) => serializeTokens(root, PADDING, PADDING);
      check('and it still round-trips', back(host) === PADDING, back(host));
    });
  });

  describe('runs that are NOT only whitespace are left alone', () => {
    test('a run with words in it is not wrapped', () => {
      const border = '1px solid var(--line)';
      const host = draw(border, [chip('var(--line)', 'line')]);
      check('a run with words in it is not wrapped', host.querySelectorAll('.embed-editor_varconnect-space').length === 0, host.innerHTML);
      check(
        'and that value round-trips too',
        serializeTokens(host, border, border) === border,
        serializeTokens(host, border, border)
      );
    });

    test('three chips get two gaps', () => {
      const inset = 'var(--a) var(--b) var(--c)';
      const host = draw(inset, [chip('var(--a)', 'a'), chip('var(--b)', 'b'), chip('var(--c)', 'c')]);
      check('every gap gets one', host.querySelectorAll('.embed-editor_varconnect-space').length === 2, host.innerHTML);
      check('and three chips still round-trip', serializeTokens(host, inset, inset) === inset, serializeTokens(host, inset, inset));
    });
  });

  describe('a lone chip', () => {
    test('is not given a space but keeps its caret slots', () => {
      const host = draw('var(--only)', [chip('var(--only)', 'only')]);
      check('a lone chip is not given a space', host.querySelectorAll('.embed-editor_varconnect-space').length === 0);
      check(
        'but keeps its caret slots either side',
        (host.textContent?.match(/​/g) || []).length === 2,
        JSON.stringify(host.textContent)
      );
    });
  });

  describe('CSS rule', () => {
    test('the space keeps its width against the field\'s nowrap', () => {
      const css = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'embed-editor.css'), 'utf8');
      const rule = css.slice(css.indexOf('.embed-editor_varconnect-space'));
      check(
        'the space keeps its width against the field\'s nowrap',
        /white-space:\s*pre/.test(rule.slice(0, rule.indexOf('}'))),
        rule.slice(0, rule.indexOf('}'))
      );
    });
  });
});
