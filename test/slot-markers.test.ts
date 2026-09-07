// @vitest-environment node
// Markers that survive a component reading its own slot.
// Ported from test/slot-markers.js — serializer via CJS; page report needs preload.js.

import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const Module = require('module') as typeof import('module') & { prototype: { require: (...args: any[]) => any } };
const { JSDOM } = require('jsdom') as typeof import('jsdom');
const PRELOAD = path.join(__dirname, '..', 'electron', 'preload.js');
const { parsePage, serializePageMarked } = require('../electron/astroParser.js') as {
  parsePage: (src: string) => { editable: boolean; reason?: string; model: any };
  serializePageMarked: (model: any, prefix?: string) => string;
};

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('slot-markers — markers that survive a component reading its own slot', () => {
  test('what the serializer writes', () => {
    const source =
      '---\nimport Layout from "../layouts/Base.astro";\nimport Wrap from "../components/Wrap.astro";\nimport Eyebrow from "../components/Eyebrow.astro";\nimport Img from "../components/Img.astro";\n---\n' +
      '<Layout title="t">\n' +
      '  <Wrap>\n' +
      '    <Eyebrow>stack</Eyebrow>\n' +
      '    <div class="a">\n' +
      '      <p class="b">deep</p>\n' +
      '    </div>\n' +
      '    <Img slot="column2" />\n' +
      '  </Wrap>\n' +
      '</Layout>\n';
    const parsed = parsePage(source);
    check('the page parses', parsed.editable, parsed.reason);
    const marked = serializePageMarked(parsed.model);

    const tagged = (tag: string, p: string) =>
      new RegExp(`<${tag}\\b[^>]*\\bdata-avb-p="${p.replace(/\./g, '\\.')}"`).test(marked);

    check('a component in slot content carries its path', tagged('Wrap', '0.0'), marked);
    check('and so does one nested deeper', tagged('Eyebrow', '0.0.0'), marked);
    check('an element in slot content carries its path', tagged('div', '0.0.1'), marked);
    check('as does an element below that element', tagged('p', '0.0.1.0'), marked);
    check('a slotted node still carries its own', tagged('Img', '0.0.2'), marked);

    for (const p of ['0.0', '0.0.0', '0.0.1', '0.0.1.0']) {
      check(`the marker pair for ${p} is still written`, marked.includes(`avb-s:${p}--`) && marked.includes(`avb-e:${p}--`), marked);
    }

    const plain = serializePageMarked(parsePage('---\n---\n<section>\n  <p>hi</p>\n</section>\n').model);
    check('the top level of a file carries it too', /<section data-avb-p=\{\["0", /.test(plain), plain);
    check('and so does what is inside it', /<p data-avb-p="0\.0">/.test(plain), plain);

    {
      const noSpread = serializePageMarked(
        parsePage('---\nconst { slides } = Astro.props;\n---\n<div class="slider">{slides.length}</div>\n').model,
        'src/components/Slider.astro|'
      );
      check(
        'a root that never asked for rest props still carries the caller’s name',
        /data-avb-p=\{\["src\/components\/Slider\.astro\|0", Astro\.props\["data-avb-p"\]\]/.test(noSpread),
        noSpread
      );

      const conditional = serializePageMarked(
        parsePage(
          '---\nconst { render = true, slides } = Astro.props;\n---\n{\n  render && slides.length > 0 && (\n    <div class="slider">x</div>\n  )\n}\n'
        ).model,
        'src/components/Slider.astro|'
      );
      check(
        'a root written as a condition carries it too',
        /<div class="slider" data-avb-p=\{\["src\/components\/Slider\.astro\|0\.0\.0", Astro\.props\["data-avb-p"\]\]/.test(conditional),
        conditional
      );

      check(
        'nothing deeper in the file does',
        !/<p data-avb-p=\{/.test(plain),
        plain
      );
    }

    const passthrough = serializePageMarked(
      parsePage('---\n---\n<div>\n  <Fragment>\n    <slot />\n  </Fragment>\n</div>\n').model
    );
    check('a <Fragment> is left alone', !/<Fragment data-avb-p/.test(passthrough), passthrough);
    check('and so is a <slot />', !/<slot data-avb-p/.test(passthrough), passthrough);

    const el = serializePageMarked(
      parsePage('---\nconst { ...rest } = Astro.props;\n---\n<span {...rest}>x</span>\n').model,
      'src/components/Icon.astro|'
    );
    const comp = serializePageMarked(
      parsePage('---\nconst { ...rest } = Astro.props;\n---\n<Svg {...rest} />\n').model,
      'src/components/Icon.astro|'
    );
    for (const [what, out] of [['an element', el], ['a component', comp]] as const) {
      check(
        `${what} that forwards rest props keeps the path that arrived`,
        /data-avb-p=\{\["src\/components\/Icon\.astro\|0", Astro\.props\["data-avb-p"\]\]\.filter\(Boolean\)\.join\(" "\)\}/.test(out),
        out
      );
    }
    check('an element writes it before the spread', el.indexOf('data-avb-p') < el.indexOf('{...rest}'), el);
    check('a component writes it after', comp.indexOf('{...rest}') < comp.indexOf('data-avb-p'), comp);
    const nested = serializePageMarked(parsePage('---\n---\n<div><span>x</span></div>\n').model);
    check(
      'a node that is neither a root nor a spread gets the plain attribute',
      /<span data-avb-p="0\.0">/.test(nested),
      nested
    );
  });

  test('what the page reports when only the tags survive', async () => {
    const dom = new JSDOM(
      `<!doctype html><body>
        <!--avb-s:0-->
        <div class="layout">
          <div class="eyebrow" data-avb-p="0.0">stack</div>
          <div class="a" data-avb-p="0.1"><p class="b" data-avb-p="0.1.0">deep</p></div>
          <div class="c" data-avb-p="0.2"><span data-avb-p="0.2">spread onto an inner element</span></div>
          <em data-avb-p="src/components/Icon.astro|0.0 0.3">two files, one element</em>
        </div>
        <!--avb-e:0-->
      </body>`,
      { url: 'http://localhost:4321/#avb-design', pretendToBeVisual: true }
    );
    const { window } = dom;
    const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
    window.Element.prototype.getBoundingClientRect = function () {
      return { ...NO_BOX, width: 100, height: 20, right: 100, bottom: 20 };
    };
    window.Range.prototype.getBoundingClientRect = () => NO_BOX;

    (global as any).window = window;
    (global as any).document = window.document;
    (global as any).location = window.location;
    Object.defineProperty(global, 'navigator', { value: window.navigator, writable: true, configurable: true });
    (global as any).MutationObserver = window.MutationObserver;
    (global as any).requestAnimationFrame = window.requestAnimationFrame.bind(window);
    (global as any).Element = window.Element;
    (global as any).Node = window.Node;

    const sent: any[] = [];
    window.parent = { postMessage: (m: any) => sent.push(m) };
    const electron = {
      contextBridge: { exposeInMainWorld: () => {} },
      ipcRenderer: { on: () => {}, send: () => {}, invoke: async () => {} },
      webUtils: {},
    };
    const realRequire = Module.prototype.require;
    Module.prototype.require = function (id: string) {
      return id === 'electron' ? electron : realRequire.apply(this, arguments as any);
    };
    (process as any).isMainFrame = false;
    delete require.cache[require.resolve(PRELOAD)];
    require(PRELOAD);
    Module.prototype.require = realRequire;
    await settle(60);

    const ev = new window.MessageEvent('message', { data: { type: 'avb:track', paths: ['0', '0.2'] } });
    Object.defineProperty(ev, 'source', { value: window.parent });
    window.dispatchEvent(ev);
    await settle(20);

    const rendered = sent.filter((m) => m.type === 'avb:rendered-nodes').pop();
    const paths = rendered?.paths || [];
    check('the page reports what rendered', !!rendered, JSON.stringify(sent.map((m) => m.type)));
    check('the wrapped node is on the page', paths.includes('0'), JSON.stringify(paths));
    for (const p of ['0.0', '0.1', '0.1.0']) {
      check(`the tag alone puts ${p} on the page`, paths.includes(p), JSON.stringify(paths));
    }
    check('an element in two namespaces answers to the page', paths.includes('0.3'), JSON.stringify(paths));
    const states = sent.filter((m) => m.type === 'avb:node-states').pop();
    check('and none of them is called hidden', !(states?.hidden || []).length, JSON.stringify(states));

    const rects = sent.filter((m) => m.type === 'avb:rects').pop();
    check(
      'a path on an element and again inside it is one copy',
      (rects?.rects?.['0.2'] || []).length === 1,
      JSON.stringify(rects?.rects?.['0.2'])
    );
    check(
      'and its classes are read once, from the outer one',
      JSON.stringify(rects?.classes?.['0.2']) === JSON.stringify([['c']]),
      JSON.stringify(rects?.classes?.['0.2'])
    );
  });
});
