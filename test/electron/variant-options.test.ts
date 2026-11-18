// The prop that chooses the branch offers every branch.
// Ported from test/variant-options.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import PropsPanel from '../../src/panels/PropsPanel.tsx';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
import type { PropSchemaEntry } from '../../electron/parse/astroParser.ts';
type AstroParserModule = {
  parsePropSchema: (src: string) => PropSchemaEntry[];
};
function requireAstroParser(): AstroParserModule {
  const _m = require('../../electron/parse/astroParser.ts');
  if (typeof _m !== 'object') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as AstroParserModule;
}
const { parsePropSchema } = requireAstroParser();
const BUTTON = [
  '---',
  'type Emphasis = "primary" | "secondary";',
  'type Kind =',
  '  | {',
  '      variant?: "main";',
  '      emphasis?: Emphasis | "link";',
  '      label?: never;',
  '      direction?: never;',
  '    }',
  '  | {',
  '      variant: "play";',
  '      emphasis?: Emphasis;',
  '      label?: string;',
  '      /** Whether it is playing. Defaults to `false`. */',
  '      pressed?: boolean;',
  '      direction?: never;',
  '    }',
  '  | {',
  '      variant: "close";',
  '      emphasis?: Emphasis;',
  '      label?: string;',
  '      pressed?: never;',
  '      direction?: never;',
  '    }',
  '  | {',
  '      variant: "arrow";',
  '      emphasis?: Emphasis;',
  '      label?: string;',
  '      pressed?: never;',
  '      /** Which way the arrow points. Defaults to `forward`. */',
  '      direction?: "forward" | "back";',
  '    };',
  'type Props = { render?: boolean } & Kind;',
  'const { variant, emphasis, label, pressed, direction } = Astro.props;',
  '---',
  '<button>{variant}{emphasis}{label}{pressed}{direction}</button>',
].join('\n');

describe('variant-options — the prop that chooses the branch offers every branch', () => {
  const parsed = parsePropSchema(BUTTON);
  const schema: PropSchemaEntry[] = Array.isArray(parsed) ? parsed : [];

  beforeAll(() => {
    Range.prototype.getBoundingClientRect = () =>
      Object.assign(new DOMRect(), { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 });
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value(): DOMRectList {
        const result: unknown = { length: 0, item: () => null, [Symbol.iterator]: function* () {} };
        if (typeof result !== 'object') throw new Error('expected object');
        if (result === null) throw new Error('expected non-null');
        return result as DOMRectList;
      },
    });
  });

  const str = (value: string) => ({ type: 'string', value });

  const mount = async (props: Record<string, unknown>) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const written: Record<string, unknown>[] = [];
    await act(async () => {
      root.render(
        React.createElement(asLoose(PropsPanel), {
          node: { id: 'n1', kind: 'component', name: 'Button', props, children: [] },
          schema,
          projectPath: '/p',
          filePath: '/p/src/pages/index.astro',
          onSetProp: (name: string, value: unknown) => written.push({ [name]: value }),
          onSetProps: (_id: string, patch: Record<string, unknown>) => written.push(patch),
          onRenameProp: () => {},
          onOpenCode: () => {},
          onSetText: () => {},
        })
      );
    });
    const fieldFor = (name: string) =>
      [...host.querySelectorAll('.props-field')].find((f) =>
        [...f.querySelectorAll('.props-label, label, .props-label-text')].some(
          (l) => l.textContent!.trim().replace(/\s+\{\}$/, '') === name
        )
      );
    const offered = async (name: string) => {
      const field = fieldFor(name);
      if (!field) return null;
      const seg = [...field.querySelectorAll('.props-seg-btn, .seg-btn, button[data-value]')];
      if (seg.length) return seg.map((b) => b.textContent!.trim());
      const trigger = field.querySelector('[aria-haspopup="listbox"]');
      if (!trigger) return null;
      await act(async () => {
        trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      const list = [...document.querySelectorAll('.u-select-option .u-select-label')].map((o) => o.textContent!.trim());
      await act(async () => {
        document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      });
      return list;
    };
    return {
      host,
      written,
      fieldFor,
      offered,
      done: async () => {
        await act(async () => { root.unmount(); });
        host.remove();
      },
    };
  };

  test('the component parses as a union', () => {
    expect(!!schema.find((f) => f.unions), ['the component parses as a union', JSON.stringify(schema.map((f) => f.name))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const variantEntry = schema.find((f) => f.name === 'variant');
    const rawOpts = variantEntry?.options;
    const variantOptions: string[] = Array.isArray(rawOpts) ? rawOpts.filter((x): x is string => typeof x === 'string') : [];
    expect(variantOptions.join() === 'main,play,close,arrow', ['and variant knows all four values', JSON.stringify(variantEntry?.options)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a paused play button is still offered every variant', async () => {
    const m = await mount({ variant: str('play'), pressed: { type: 'expr', value: 'true' } });
    const list = await m.offered('variant');
    expect(list !== null, ['the variant field is there', m.host.textContent!.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    for (const v of ['main', 'play', 'close', 'arrow']) {
      expect((list || []).includes(v), [`a paused play button is still offered ${v}`, JSON.stringify(list)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    await m.done();
  });

  test('and so is one that is not pressed', async () => {
    const m = await mount({ variant: str('play') });
    const list = await m.offered('variant');
    expect((list || []).length === 4, ['and so is one that is not pressed', JSON.stringify(list)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('an arrow button offers every variant too', async () => {
    const m = await mount({ variant: str('arrow'), direction: str('back') });
    const list = await m.offered('variant');
    expect((list || []).length === 4, ['an arrow button offers every variant too', JSON.stringify(list)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('emphasis is still narrowed by the branch in force', async () => {
    {
      const m = await mount({ variant: str('play') });
      const list = await m.offered('emphasis');
      expect(!(list || []).includes('link'), ['a play button is not offered link', JSON.stringify(list)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect((list || []).length === 2, ['but is offered the two it has', JSON.stringify(list)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await m.done();
    }
    {
      const m = await mount({ variant: str('main') });
      const list = await m.offered('emphasis');
      expect((list || []).includes('link'), ['a main button is offered link', JSON.stringify(list)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await m.done();
    }
  });

  test('picking close clears pressed in the same edit', async () => {
    const m = await mount({ variant: str('play'), pressed: { type: 'expr', value: 'true' } });
    const field = m.fieldFor('variant');
    const trigger = field?.querySelector('[aria-haspopup="listbox"]');
    if (!trigger) {
      expect(false, ['picking close clears pressed', 'no variant dropdown to open'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    } else {
      await act(async () => {
        trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      const close = [...document.querySelectorAll('.u-select-option .u-select-label')].find(
        (o) => o.textContent!.trim() === 'close'
      );
      if (!close) {
        expect(false, ['picking close clears pressed', 'close was not in the list'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      } else {
        await act(async () => {
          close.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        const patch = m.written[m.written.length - 1] || {};
        const pv = patch.variant;
        const patchVariant = (typeof pv === 'object' && pv !== null) ? pv as { value?: string } : undefined;
        expect(patchVariant?.value === 'close', ['picking close writes close', JSON.stringify(patch)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        expect('pressed' in patch && patch.pressed === undefined, ['and takes pressed with it, in the same edit', JSON.stringify(patch)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
    }
    await m.done();
  });

  test('narrowing asks whether the prop chooses the branch', () => {
    const panel = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'panels', 'PropsPanel.tsx'), 'utf8');
    expect(/choosesBranch\(union, field\.name\)/.test(panel), ['narrowing asks whether the prop chooses the branch', 'narrowOptions no longer excuses the discriminant'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/pinning > 1/.test(panel), ['and a prop pinned by one branch alone does not count as choosing', 'a single pinned branch would make direction a chooser'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
