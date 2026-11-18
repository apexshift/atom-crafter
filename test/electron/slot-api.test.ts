// Slots a component takes without ever writing <slot />.
// Ported from test/slot-api.js — parser via CJS, panel via Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import PropsPanel from '../../src/panels/PropsPanel.tsx';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }

const require = createRequire(import.meta.url);

type AstroParserModule = {
  parseSlots: (src: string) => string[];
  defaultSlotInline: (src: string) => boolean;
};

function requireAstroParser(): AstroParserModule {
  const m = require('../../electron/parse/astroParser.ts');
  if (typeof m !== 'object') throw new Error('astroParser must be an object');
  if (m === null) throw new Error('astroParser must be non-null');
  return m as AstroParserModule;
}

const { parseSlots, defaultSlotInline } = requireAstroParser();
const page = (frontmatter: string, body: string) => `---\n${frontmatter}\n---\n${body}\n`;
const slots = (fm: string, body: string) => JSON.stringify(parseSlots(page(fm, body)));
const inline = (fm: string, body: string) => defaultSlotInline(page(fm, body));

describe('slot-api — slots a component takes without ever writing <slot />', () => {
  beforeAll(() => {
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => Object.assign(new DOMRect(), { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }),
    });
    Object.defineProperty(Range.prototype, 'getClientRects', {
      configurable: true,
      value: () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }),
    });
  });

  test('the old way, unchanged', () => {
    expect(slots('', '<div><slot /></div>') === '["default"]', 'a plain <slot /> is the default slot').toBe(true);
    expect(slots('', '<div><slot name="footer" /></div>') === '["footer"]', ['a named slot is named', slots('', '<div><slot name="footer" /></div>')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(slots('', '<div><slot name="footer" /><slot /></div>') === '["default","footer"]', ['and both together put the default first', slots('', '<div><slot name="footer" /><slot /></div>')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(slots('', '<hr />') === '[]', 'a component with no slot at all takes none').toBe(true);
  });

  test('read through Astro.slots', () => {
    expect(slots('const c = await Astro.slots.render();', '<p set:html={c} />') === '["default"]', ['render() with nothing named is the default slot', slots('const c = await Astro.slots.render();', '<p set:html={c} />')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(slots("const c = await Astro.slots.render('footer');", '<p set:html={c} />') === '["footer"]', ['render("x") names its slot', slots("const c = await Astro.slots.render('footer');", '<p set:html={c} />')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(slots('const has = Astro.slots.has("background");', '<div />') === '["background"]', ['has("x") counts too — asking is taking', slots('const has = Astro.slots.has("background");', '<div />')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(slots('const c = await slotContent(Astro.slots);', '<div set:html={c} />') === '["default"]', ['a helper given Astro.slots and nothing else means the default', slots('const c = await slotContent(Astro.slots);', '<div set:html={c} />')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    {
      const fm =
        'const column1 = await slotContent(Astro.slots);\nconst column2 = await slotContent(Astro.slots, "column2");';
      expect(slots(fm, '<div />') === '["default","column2"]', ['and both columns of a two-slot layout are found', slots(fm, '<div />')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    {
      const fm = 'const a = await slotContent(Astro.slots);\nconst b = await slotContent(Astro.slots, "aside");';
      expect(slots(fm, '<div />') === '["default","aside"]', ['a call cannot borrow the name of a later one', slots(fm, '<div />')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(slots('const c = await Astro.slots.render(name);', '<div set:html={c} />') === '["default"]', ['a variable slot name reads as the default rather than as itself', slots('const c = await Astro.slots.render(name);', '<div set:html={c} />')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what a file says about itself is not what it does', () => {
    {
      const fm =
        '/**\n * A <script> never reaches the page when the parent consumes it through\n * `Astro.slots.render()`, which is how `Section` handles its slots.\n */\nconst id = "x";';
      expect(slots(fm, '<div />') === '[]', ['a comment about Astro.slots declares no slot', slots(fm, '<div />')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(slots('// uses Astro.slots.render("aside") one day\nconst x = 1;', '<div />') === '[]', ['nor does a line comment', slots('// uses Astro.slots.render("aside") one day\nconst x = 1;', '<div />')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(slots('', '<div><!-- Astro.slots.render("aside") --></div>') === '[]', ['and an html comment in the body says nothing either', slots('', '<div><!-- Astro.slots.render("aside") --></div>')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(slots('const c = await Astro.slots.render();', '<a href="https://x.dev">link</a>\n<p set:html={c} />') === '["default"]', ['a url keeps the rest of its line', slots('const c = await Astro.slots.render();', '<a href="https://x.dev">link</a>\n<p set:html={c} />')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('where the content lands decides what arrives in it', () => {
    expect(inline('', '<p><slot /></p>') === true, 'a slot inside a <p> wants words').toBe(true);
    expect(inline('', '<div><slot /></div>') === false, 'a slot inside a <div> wants blocks').toBe(true);
    expect(inline('const c = await slotContent(Astro.slots);', '<p><Fragment set:html={c} /></p>') === true, ['set:html inside a <p> wants words', String(inline('const c = await slotContent(Astro.slots);', '<p><Fragment set:html={c} /></p>'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(inline('const c = await slotContent(Astro.slots);', '<div><Fragment set:html={c} /></div>') === false, 'set:html inside a <div> wants blocks').toBe(true);
    {
      const fm = 'const { tag = "p" } = Astro.props;\nconst Tag = tag;\nconst c = await slotContent(Astro.slots);';
      expect(inline(fm, '<Tag><Fragment set:html={c} /></Tag>') === true, ['and a dynamic tag is resolved before it is judged', String(inline(fm, '<Tag><Fragment set:html={c} /></Tag>'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(inline('const c = await slotContent(Astro.slots);', '<p set:html={c} />') === true, ['an element that takes the content directly is the wrapper', String(inline('const c = await slotContent(Astro.slots);', '<p set:html={c} />'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(inline('const c = await slotContent(Astro.slots, "aside");', '<p><Fragment set:html={c} /></p>') === false, ['a named slot never decides this', String(inline('const c = await slotContent(Astro.slots, "aside");', '<p><Fragment set:html={c} /></p>'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  const LUMOS = '/Users/timothyricks/Documents/Projects/lumos-framework/src/components';
  const findComponent = (dir: string, name: string): string | null => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const hit = findComponent(full, name);
        if (hit) return hit;
      } else if (entry.name === `${name}.astro`) {
        return fs.readFileSync(full, 'utf8');
      }
    }
    return null;
  };

  const onceReal = fs.existsSync(LUMOS)
    ? test
    : test.skip;

  onceReal('the files this came from', () => {
    const read = (n: string) => findComponent(LUMOS, n);
    const source = (name: string, run: (src: string) => void) => {
      const src = read(name);
      if (src == null) return;
      run(src);
    };
    source('Paragraph', (src) => {
      expect(JSON.stringify(parseSlots(src)) === '["default"]', ['the real <Paragraph> takes content', JSON.stringify(parseSlots(src))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(defaultSlotInline(src) === true, 'and it takes words').toBe(true);
    });
    source('ContentWrapper', (src) => {
      expect(JSON.stringify(parseSlots(src)) === '["default","column2"]', ['the real <ContentWrapper> offers its second column', JSON.stringify(parseSlots(src))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(defaultSlotInline(src) === false, 'while it takes blocks, not words').toBe(true);
    });
    source('Img', (src) => {
      expect(JSON.stringify(parseSlots(src)) === '[]', ['a component with no slots still reports none', JSON.stringify(parseSlots(src))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  test('a component that takes content is offered a Content field', async () => {
    const mount = async (takesSlotText: boolean) => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(
          React.createElement(asLoose(PropsPanel), {
            node: { id: 'n1', kind: 'component', name: 'Paragraph', props: {}, children: [] },
            projectPath: '/p',
            schema: [],
            takesSlotText,
            onSetProp: () => {},
            onSetProps: () => {},
            onRenameProp: () => {},
            onOpenCode: () => {},
            onSetText: () => {},
          })
        );
      });
      const labels = [...host.querySelectorAll('.prop-label')].map((n) => n.textContent!.trim());
      await act(async () => root.unmount());
      host.remove();
      return labels;
    };

    const withSlot = await mount(true);
    expect(withSlot.includes('Content'), ['a component that takes content is offered a Content field', JSON.stringify(withSlot)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const without = await mount(false);
    expect(!without.includes('Content'), ['one that takes none is not', JSON.stringify(without)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
