// The prop that chooses the branch offers every branch.
// Ported from test/variant-options.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import PropsPanel from '../src/panels/PropsPanel.jsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { parsePropSchema } = require('../electron/astroParser.js') as {
  parsePropSchema: (src: string) => any;
};

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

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
  const schema = Array.isArray(parsed) ? parsed : [...parsed.values()];

  beforeAll(() => {
    Range.prototype.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 } as DOMRect);
    Range.prototype.getClientRects = () =>
      ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
  });

  const str = (value: string) => ({ type: 'string', value });

  const mount = async (props: Record<string, unknown>) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const written: any[] = [];
    await act(async () => {
      root.render(
        React.createElement(PropsPanel as any, {
          node: { id: 'n1', kind: 'component', name: 'Button', props, children: [] },
          schema,
          projectPath: '/p',
          filePath: '/p/src/pages/index.astro',
          onSetProp: (name: string, value: unknown) => written.push({ [name]: value }),
          onSetProps: (_id: string, patch: unknown) => written.push(patch),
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
      const trigger = field.querySelector('.dd-trigger');
      if (!trigger) return null;
      await act(async () => {
        trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      const list = [...document.querySelectorAll('.dd-option-label')].map((o) => o.textContent!.trim());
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
    check('the component parses as a union', !!schema.find((f: any) => f.unions), JSON.stringify(schema.map((f: any) => f.name)));
    check(
      'and variant knows all four values',
      (schema.find((f: any) => f.name === 'variant')?.options || []).join() === 'main,play,close,arrow',
      JSON.stringify(schema.find((f: any) => f.name === 'variant')?.options)
    );
  });

  test('a paused play button is still offered every variant', async () => {
    const m = await mount({ variant: str('play'), pressed: { type: 'expr', value: 'true' } });
    const list = await m.offered('variant');
    check('the variant field is there', list !== null, m.host.textContent!.slice(0, 200));
    for (const v of ['main', 'play', 'close', 'arrow']) {
      check(`a paused play button is still offered ${v}`, (list || []).includes(v), JSON.stringify(list));
    }
    await m.done();
  });

  test('and so is one that is not pressed', async () => {
    const m = await mount({ variant: str('play') });
    const list = await m.offered('variant');
    check('and so is one that is not pressed', (list || []).length === 4, JSON.stringify(list));
    await m.done();
  });

  test('an arrow button offers every variant too', async () => {
    const m = await mount({ variant: str('arrow'), direction: str('back') });
    const list = await m.offered('variant');
    check('an arrow button offers every variant too', (list || []).length === 4, JSON.stringify(list));
    await m.done();
  });

  test('emphasis is still narrowed by the branch in force', async () => {
    {
      const m = await mount({ variant: str('play') });
      const list = await m.offered('emphasis');
      check('a play button is not offered link', !(list || []).includes('link'), JSON.stringify(list));
      check('but is offered the two it has', (list || []).length === 2, JSON.stringify(list));
      await m.done();
    }
    {
      const m = await mount({ variant: str('main') });
      const list = await m.offered('emphasis');
      check('a main button is offered link', (list || []).includes('link'), JSON.stringify(list));
      await m.done();
    }
  });

  test('picking close clears pressed in the same edit', async () => {
    const m = await mount({ variant: str('play'), pressed: { type: 'expr', value: 'true' } });
    const field = m.fieldFor('variant');
    const trigger = field?.querySelector('.dd-trigger');
    if (!trigger) {
      check('picking close clears pressed', false, 'no variant dropdown to open');
    } else {
      await act(async () => {
        trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      const close = [...document.querySelectorAll('.dd-option-label')].find(
        (o) => o.textContent!.trim() === 'close'
      );
      if (!close) {
        check('picking close clears pressed', false, 'close was not in the list');
      } else {
        await act(async () => {
          close.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        const patch = m.written[m.written.length - 1] || {};
        check('picking close writes close', patch.variant?.value === 'close', JSON.stringify(patch));
        check(
          'and takes pressed with it, in the same edit',
          'pressed' in patch && patch.pressed === undefined,
          JSON.stringify(patch)
        );
      }
    }
    await m.done();
  });

  test('narrowing asks whether the prop chooses the branch', () => {
    const panel = fs.readFileSync(path.join(__dirname, '..', 'src', 'panels', 'PropsPanel.jsx'), 'utf8');
    check(
      'narrowing asks whether the prop chooses the branch',
      /choosesBranch\(union, field\.name\)/.test(panel),
      'narrowOptions no longer excuses the discriminant'
    );
    check(
      'and a prop pinned by one branch alone does not count as choosing',
      /pinning > 1/.test(panel),
      'a single pinned branch would make direction a chooser'
    );
  });
});
