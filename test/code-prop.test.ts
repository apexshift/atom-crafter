// A prop that takes an array, typed into.
// Ported from test/code-prop.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { BindField } from '../src/panels/PropsPanel.jsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const require = createRequire(import.meta.url);
const { parsePropSchema } = require('../electron/astroParser.js') as {
  parsePropSchema: (src: string) => any[];
};

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('code-prop — a prop that takes an array, typed into', () => {
  beforeAll(() => {
    Range.prototype.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 } as DOMRect);
    Range.prototype.getClientRects = () =>
      ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
  });

  const ARRAY = '["Designer", "Developer"]';

  const mount = async (field: any, value: any) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const wrote: any[] = [];
    await act(async () => {
      root.render(
        React.createElement(BindField as any, {
          value,
          field,
          placeholder: '',
          bindCtx: { props: [{ name: 'jobs' }] },
          onChange: (v: any) => wrote.push(v),
        })
      );
    });
    const box = () => host.querySelector('.bind-input');
    const type = async (text: string) => {
      const el = box();
      if (!el) return false;
      await act(async () => {
        el.textContent = text;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      return true;
    };
    return {
      host,
      wrote,
      box,
      type,
      code: () => host.querySelector('.cm-editor'),
      done: async () => {
        await act(async () => { root.unmount(); });
        host.remove();
      },
    };
  };

  test('the report — typing an array writes an expression', async () => {
    const m = await mount({ name: 'options', type: 'code' }, { type: 'expr', value: 'jobs' });
    check('a prop bound to a name shows a field to type in', !!m.box(), m.host.innerHTML.slice(0, 160));
    const typed = await m.type(ARRAY);
    check('the array can be typed', typed);
    const last = m.wrote[m.wrote.length - 1];
    check('and is written as an expression', last?.type === 'expr', JSON.stringify(last));
    check('with the array itself as the value', last?.value === ARRAY, JSON.stringify(last));
    check(
      'not as a quoted string',
      !(last?.type === 'string'),
      'options="[…]" is a string the component calls .map on'
    );
    await m.done();
  });

  test('an array value gets the code editor', async () => {
    const m = await mount({ name: 'options', type: 'code' }, { type: 'expr', value: ARRAY });
    check('an array value gets the code editor', !!m.code(), m.host.innerHTML.slice(0, 200));
    check('rather than a field of chips and text', !m.box(), m.host.innerHTML.slice(0, 200));
    await m.done();
  });

  test('a text prop still writes text', async () => {
    const m = await mount({ name: 'heading', type: 'string' }, { type: 'string', value: 'Hi' });
    await m.type(ARRAY);
    const last = m.wrote[m.wrote.length - 1];
    check('a text prop still writes text', last?.type === 'string', JSON.stringify(last));
    check('with what was typed in it', last?.value === ARRAY, JSON.stringify(last));
    await m.done();
  });

  test('a number prop still writes an expression', async () => {
    const m = await mount({ name: 'cols', type: 'number' }, { type: 'expr', value: '3' });
    await m.type('4');
    const last = m.wrote[m.wrote.length - 1];
    check('a number prop still writes an expression', last?.type === 'expr', JSON.stringify(last));
    await m.done();
  });

  test('the type has to be read before any of this can happen', () => {
    const withType = (decl: string) => {
      const src = `---\ninterface Props {\n  ${decl}\n}\nconst { items } = Astro.props;\n---\n<div/>\n`;
      return (parsePropSchema(src).find((p) => p.name === 'items') || {}).type;
    };
    check(
      'an array of objects, written the way TypeScript writes one',
      withType('items?: { title: string; text: string }[];') === 'code',
      withType('items?: { title: string; text: string }[];')
    );
    check(
      'and with commas, which always worked',
      withType('items?: { title: string, text: string }[];') === 'code',
      withType('items?: { title: string, text: string }[];')
    );
    check('a named array is still code', withType('items?: Item[];') === 'code', withType('items?: Item[];'));
    check('and so is a plain one', withType('items?: string[];') === 'code', withType('items?: string[];'));
    check(
      'a Record with a shape in it is still attributes',
      withType('items?: Record<string, { a: string; b: number }>;') === 'attrs',
      withType('items?: Record<string, { a: string; b: number }>;')
    );
    const many = `---\ninterface Props {\n  /** The rows. */\n  items?: { title: string; text: string }[];\n  variant?: "stack" | "row";\n  count?: number;\n}\nconst { items } = Astro.props;\n---\n<div/>\n`;
    const schema = parsePropSchema(many);
    const type = (n: string) => (schema.find((p) => p.name === n) || {}).type;
    check('the prop after it is still read', type('variant') === 'enum', type('variant'));
    check('and the one after that', type('count') === 'number', type('count'));
    check(
      'and the note above it is still its own',
      /The rows/.test((schema.find((p) => p.name === 'items') || {}).doc || ''),
      JSON.stringify((schema.find((p) => p.name === 'items') || {}).doc)
    );
  });

  test('a union of shapes still knows the array member', () => {
    const src = `---\ntype Props =\n  | { variant: "list"; items: { title: string; text: string }[] }\n  | { variant: "plain"; text: string };\nconst { variant } = Astro.props as Props;\n---\n<div/>\n`;
    const schema = parsePropSchema(src);
    const union = (schema.find((p) => p.unions) || {}).unions || [];
    const names = union[0] ? union[0].names : [];
    check('a branch knows the array member it declares', names.includes('items'), JSON.stringify(names));
    check('beside the ones it always knew', names.includes('variant') && names.includes('text'), JSON.stringify(names));
  });

  test('the rule, where it lives', () => {
    const panel = fs.readFileSync(path.join(ROOT, 'src', 'panels', 'PropsPanel.jsx'), 'utf8');
    check(
      'a code prop is written as an expression',
      /field\?\.type === 'code' \|\|/.test(panel),
      'nothing marks an array prop as written-as-code'
    );
    check(
      'and its parts join as code rather than into a template',
      /mode: field\?\.type === 'code' \? 'code' : mode/.test(panel),
      'text beside a chip would be quoted into a template string'
    );
  });
});
