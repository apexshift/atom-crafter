// A prop that takes an array, typed into.
// Ported from test/code-prop.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { BindField } from '../../src/panels/PropsPanel.tsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const require = createRequire(import.meta.url);
function requireAstroParser() {
  const _m = require('../../electron/parse/astroParser.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as { parsePropSchema: (src: string) => { name: string; type: string; doc?: string; unions?: unknown[]; [key: string]: unknown }[] };
}
const { parsePropSchema } = requireAstroParser();
describe('code-prop — a prop that takes an array, typed into', () => {
  beforeAll(() => {
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => new DOMRect(),
    });
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value: () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }),
    });
  });

  const ARRAY = '["Designer", "Developer"]';

  const mount = async (field: unknown, value: unknown) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const wrote: { type?: string; value?: unknown; [k: string]: unknown }[] = [];
    function asLoose(c: unknown): React.ComponentType<Record<string, unknown>> {
      if (typeof c !== 'function') throw new Error('expected component');
      return c as React.ComponentType<Record<string, unknown>>;
    }
    await act(async () => {
      root.render(
        React.createElement(asLoose(BindField), {
          value,
          field,
          placeholder: '',
          bindCtx: { props: [{ name: 'jobs' }] },
          onChange: (v: unknown) => {
            if (typeof v === 'object' && v !== null) wrote.push(v as typeof wrote[number]);
          },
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
    expect(!!m.box(), ['a prop bound to a name shows a field to type in', m.host.innerHTML.slice(0, 160)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const typed = await m.type(ARRAY);
    expect(typed, 'the array can be typed').toBe(true);
    const last = m.wrote[m.wrote.length - 1];
    expect(last?.type === 'expr', ['and is written as an expression', JSON.stringify(last)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(last?.value === ARRAY, ['with the array itself as the value', JSON.stringify(last)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!(last?.type === 'string'), ['not as a quoted string', 'options="[…]" is a string the component calls .map on'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('an array value gets the code editor', async () => {
    const m = await mount({ name: 'options', type: 'code' }, { type: 'expr', value: ARRAY });
    expect(!!m.code(), ['an array value gets the code editor', m.host.innerHTML.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!m.box(), ['rather than a field of chips and text', m.host.innerHTML.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('a text prop still writes text', async () => {
    const m = await mount({ name: 'heading', type: 'string' }, { type: 'string', value: 'Hi' });
    await m.type(ARRAY);
    const last = m.wrote[m.wrote.length - 1];
    expect(last?.type === 'string', ['a text prop still writes text', JSON.stringify(last)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(last?.value === ARRAY, ['with what was typed in it', JSON.stringify(last)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('a number prop still writes an expression', async () => {
    const m = await mount({ name: 'cols', type: 'number' }, { type: 'expr', value: '3' });
    await m.type('4');
    const last = m.wrote[m.wrote.length - 1];
    expect(last?.type === 'expr', ['a number prop still writes an expression', JSON.stringify(last)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('the type has to be read before any of this can happen', () => {
    const withType = (decl: string) => {
      const src = `---\ninterface Props {\n  ${decl}\n}\nconst { items } = Astro.props;\n---\n<div/>\n`;
      return parsePropSchema(src).find((p) => p.name === 'items')?.type;
    };
    expect(withType('items?: { title: string; text: string }[];') === 'code', ['an array of objects, written the way TypeScript writes one', withType('items?: { title: string; text: string }[];')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(withType('items?: { title: string, text: string }[];') === 'code', ['and with commas, which always worked', withType('items?: { title: string, text: string }[];')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(withType('items?: Item[];') === 'code', ['a named array is still code', withType('items?: Item[];')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(withType('items?: string[];') === 'code', ['and so is a plain one', withType('items?: string[];')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(withType('items?: Record<string, { a: string; b: number }>;') === 'attrs', ['a Record with a shape in it is still attributes', withType('items?: Record<string, { a: string; b: number }>;')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const many = `---\ninterface Props {\n  /** The rows. */\n  items?: { title: string; text: string }[];\n  variant?: "stack" | "row";\n  count?: number;\n}\nconst { items } = Astro.props;\n---\n<div/>\n`;
    const schema = parsePropSchema(many);
    const type = (n: string) => schema.find((p) => p.name === n)?.type;
    expect(type('variant') === 'enum', ['the prop after it is still read', type('variant')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(type('count') === 'number', ['and the one after that', type('count')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/The rows/.test(schema.find((p) => p.name === 'items')?.doc || ''), ['and the note above it is still its own', JSON.stringify(schema.find((p) => p.name === 'items')?.doc)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a union of shapes still knows the array member', () => {
    const src = `---\ntype Props =\n  | { variant: "list"; items: { title: string; text: string }[] }\n  | { variant: "plain"; text: string };\nconst { variant } = Astro.props as Props;\n---\n<div/>\n`;
    const schema = parsePropSchema(src);
    const unionEntry = schema.find((p) => p.unions);
    const rawUnions = unionEntry?.unions;
    if (!Array.isArray(rawUnions)) throw new Error('no unions found');
    const union = rawUnions as { names: string[] }[];
    const firstUnion = union[0];
    const names: string[] = firstUnion ? firstUnion.names : [];
    expect(names.includes('items'), ['a branch knows the array member it declares', JSON.stringify(names)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(names.includes('variant') && names.includes('text'), ['beside the ones it always knew', JSON.stringify(names)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the rule, where it lives', () => {
    // PropsPanel.tsx was decomposed into single-responsibility modules (see
    // wayfinder #260 / #275); BindField's code-vs-template rule now lives in
    // propBindings.tsx, so the source check reads both concatenated.
    const panel = [
      'panels/PropsPanel.tsx',
      'panels/propBindings.tsx',
    ]
      .map((rel) => fs.readFileSync(path.join(ROOT, 'src', rel), 'utf8'))
      .join('\n');
    expect(/field\?\.type === 'code' \|\|/.test(panel), ['a code prop is written as an expression', 'nothing marks an array prop as written-as-code'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/mode: field\?\.type === 'code' \? 'code' : mode/.test(panel), ['and its parts join as code rather than into a template', 'text beside a chip would be quoted into a template string'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
