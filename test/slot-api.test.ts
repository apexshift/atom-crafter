// Slots a component takes without ever writing <slot />.
// Ported from test/slot-api.js — parser via CJS, panel via Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import PropsPanel from '../src/panels/PropsPanel.jsx';

const require = createRequire(import.meta.url);
const { parseSlots, defaultSlotInline } = require('../electron/astroParser.js') as {
  parseSlots: (src: string) => string[];
  defaultSlotInline: (src: string) => boolean;
};

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const page = (frontmatter: string, body: string) => `---\n${frontmatter}\n---\n${body}\n`;
const slots = (fm: string, body: string) => JSON.stringify(parseSlots(page(fm, body)));
const inline = (fm: string, body: string) => defaultSlotInline(page(fm, body));

describe('slot-api — slots a component takes without ever writing <slot />', () => {
  beforeAll(() => {
    Range.prototype.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 } as DOMRect);
    Range.prototype.getClientRects = () =>
      ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
  });

  test('the old way, unchanged', () => {
    check('a plain <slot /> is the default slot', slots('', '<div><slot /></div>') === '["default"]');
    check(
      'a named slot is named',
      slots('', '<div><slot name="footer" /></div>') === '["footer"]',
      slots('', '<div><slot name="footer" /></div>')
    );
    check(
      'and both together put the default first',
      slots('', '<div><slot name="footer" /><slot /></div>') === '["default","footer"]',
      slots('', '<div><slot name="footer" /><slot /></div>')
    );
    check('a component with no slot at all takes none', slots('', '<hr />') === '[]');
  });

  test('read through Astro.slots', () => {
    check(
      'render() with nothing named is the default slot',
      slots('const c = await Astro.slots.render();', '<p set:html={c} />') === '["default"]',
      slots('const c = await Astro.slots.render();', '<p set:html={c} />')
    );
    check(
      'render("x") names its slot',
      slots("const c = await Astro.slots.render('footer');", '<p set:html={c} />') === '["footer"]',
      slots("const c = await Astro.slots.render('footer');", '<p set:html={c} />')
    );
    check(
      'has("x") counts too — asking is taking',
      slots('const has = Astro.slots.has("background");', '<div />') === '["background"]',
      slots('const has = Astro.slots.has("background");', '<div />')
    );
    check(
      'a helper given Astro.slots and nothing else means the default',
      slots('const c = await slotContent(Astro.slots);', '<div set:html={c} />') === '["default"]',
      slots('const c = await slotContent(Astro.slots);', '<div set:html={c} />')
    );
    {
      const fm =
        'const column1 = await slotContent(Astro.slots);\nconst column2 = await slotContent(Astro.slots, "column2");';
      check(
        'and both columns of a two-slot layout are found',
        slots(fm, '<div />') === '["default","column2"]',
        slots(fm, '<div />')
      );
    }
    {
      const fm = 'const a = await slotContent(Astro.slots);\nconst b = await slotContent(Astro.slots, "aside");';
      check('a call cannot borrow the name of a later one', slots(fm, '<div />') === '["default","aside"]', slots(fm, '<div />'));
    }
    check(
      'a variable slot name reads as the default rather than as itself',
      slots('const c = await Astro.slots.render(name);', '<div set:html={c} />') === '["default"]',
      slots('const c = await Astro.slots.render(name);', '<div set:html={c} />')
    );
  });

  test('what a file says about itself is not what it does', () => {
    {
      const fm =
        '/**\n * A <script> never reaches the page when the parent consumes it through\n * `Astro.slots.render()`, which is how `Section` handles its slots.\n */\nconst id = "x";';
      check('a comment about Astro.slots declares no slot', slots(fm, '<div />') === '[]', slots(fm, '<div />'));
    }
    check(
      'nor does a line comment',
      slots('// uses Astro.slots.render("aside") one day\nconst x = 1;', '<div />') === '[]',
      slots('// uses Astro.slots.render("aside") one day\nconst x = 1;', '<div />')
    );
    check(
      'and an html comment in the body says nothing either',
      slots('', '<div><!-- Astro.slots.render("aside") --></div>') === '[]',
      slots('', '<div><!-- Astro.slots.render("aside") --></div>')
    );
    check(
      'a url keeps the rest of its line',
      slots('const c = await Astro.slots.render();', '<a href="https://x.dev">link</a>\n<p set:html={c} />') === '["default"]',
      slots('const c = await Astro.slots.render();', '<a href="https://x.dev">link</a>\n<p set:html={c} />')
    );
  });

  test('where the content lands decides what arrives in it', () => {
    check('a slot inside a <p> wants words', inline('', '<p><slot /></p>') === true);
    check('a slot inside a <div> wants blocks', inline('', '<div><slot /></div>') === false);
    check(
      'set:html inside a <p> wants words',
      inline('const c = await slotContent(Astro.slots);', '<p><Fragment set:html={c} /></p>') === true,
      String(inline('const c = await slotContent(Astro.slots);', '<p><Fragment set:html={c} /></p>'))
    );
    check(
      'set:html inside a <div> wants blocks',
      inline('const c = await slotContent(Astro.slots);', '<div><Fragment set:html={c} /></div>') === false
    );
    {
      const fm = 'const { tag = "p" } = Astro.props;\nconst Tag = tag;\nconst c = await slotContent(Astro.slots);';
      check(
        'and a dynamic tag is resolved before it is judged',
        inline(fm, '<Tag><Fragment set:html={c} /></Tag>') === true,
        String(inline(fm, '<Tag><Fragment set:html={c} /></Tag>'))
      );
    }
    check(
      'an element that takes the content directly is the wrapper',
      inline('const c = await slotContent(Astro.slots);', '<p set:html={c} />') === true,
      String(inline('const c = await slotContent(Astro.slots);', '<p set:html={c} />'))
    );
    check(
      'a named slot never decides this',
      inline('const c = await slotContent(Astro.slots, "aside");', '<p><Fragment set:html={c} /></p>') === false,
      String(inline('const c = await slotContent(Astro.slots, "aside");', '<p><Fragment set:html={c} /></p>'))
    );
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
      check('the real <Paragraph> takes content', JSON.stringify(parseSlots(src)) === '["default"]', JSON.stringify(parseSlots(src)));
      check('and it takes words', defaultSlotInline(src) === true);
    });
    source('ContentWrapper', (src) => {
      check(
        'the real <ContentWrapper> offers its second column',
        JSON.stringify(parseSlots(src)) === '["default","column2"]',
        JSON.stringify(parseSlots(src))
      );
      check('while it takes blocks, not words', defaultSlotInline(src) === false);
    });
    source('Img', (src) => {
      check('a component with no slots still reports none', JSON.stringify(parseSlots(src)) === '[]', JSON.stringify(parseSlots(src)));
    });
  });

  test('a component that takes content is offered a Content field', async () => {
    const mount = async (takesSlotText: boolean) => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(
          React.createElement(PropsPanel as any, {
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
    check('a component that takes content is offered a Content field', withSlot.includes('Content'), JSON.stringify(withSlot));
    const without = await mount(false);
    check('one that takes none is not', !without.includes('Content'), JSON.stringify(without));
  });
});
