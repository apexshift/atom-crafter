// @vitest-environment jsdom
// Markers that survive a component reading its own slot.
// Ported from test/slot-markers.js

import { createRequire } from 'module';
import { designHash, loadPreload } from '../loadPreload.ts';

const require = createRequire(import.meta.url);
import type { PageModel } from '../../electron/parse/astroParser.ts';
type AstroParserModule = {
  parsePage: (src: string) => { editable: boolean; reason?: string; model: PageModel };
  serializePageMarked: (model: PageModel, prefix?: string) => string;
};
function requireAstroParser(): AstroParserModule {
  const _m = require('../../electron/parse/astroParser.ts');
  if (typeof _m !== 'object') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as AstroParserModule;
}
const { parsePage, serializePageMarked } = requireAstroParser();const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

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
    expect(parsed.editable, ['the page parses', parsed.reason].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const marked = serializePageMarked(parsed.model);

    const tagged = (tag: string, p: string) =>
      new RegExp(`<${tag}\\b[^>]*\\bdata-atom-p="${p.replace(/\./g, '\\.')}"`).test(marked);

    expect(tagged('Wrap', '0.0'), ['a component in slot content carries its path', marked].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(tagged('Eyebrow', '0.0.0'), ['and so does one nested deeper', marked].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(tagged('div', '0.0.1'), ['an element in slot content carries its path', marked].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(tagged('p', '0.0.1.0'), ['as does an element below that element', marked].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(tagged('Img', '0.0.2'), ['a slotted node still carries its own', marked].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    for (const p of ['0.0', '0.0.0', '0.0.1', '0.0.1.0']) {
      expect(marked.includes(`atom-s:${p}--`) && marked.includes(`atom-e:${p}--`), [`the marker pair for ${p} is still written`, marked].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    const plain = serializePageMarked(parsePage('---\n---\n<section>\n  <p>hi</p>\n</section>\n').model);
    expect(/<section data-atom-p=\{\["0", /.test(plain), ['the top level of a file carries it too', plain].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/<p data-atom-p="0\.0">/.test(plain), ['and so does what is inside it', plain].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    {
      const noSpread = serializePageMarked(
        parsePage('---\nconst { slides } = Astro.props;\n---\n<div class="slider">{slides.length}</div>\n').model,
        'src/components/Slider.astro|'
      );
      expect(/data-atom-p=\{\["src\/components\/Slider\.astro\|0", Astro\.props\["data-atom-p"\]\]/.test(noSpread), ['a root that never asked for rest props still carries the caller’s name', noSpread].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const conditional = serializePageMarked(
        parsePage(
          '---\nconst { render = true, slides } = Astro.props;\n---\n{\n  render && slides.length > 0 && (\n    <div class="slider">x</div>\n  )\n}\n'
        ).model,
        'src/components/Slider.astro|'
      );
      expect(/<div class="slider" data-atom-p=\{\["src\/components\/Slider\.astro\|0\.0\.0", Astro\.props\["data-atom-p"\]\]/.test(conditional), ['a root written as a condition carries it too', conditional].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      expect(!/<p data-atom-p=\{/.test(plain), ['nothing deeper in the file does', plain].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    const passthrough = serializePageMarked(
      parsePage('---\n---\n<div>\n  <Fragment>\n    <slot />\n  </Fragment>\n</div>\n').model
    );
    expect(!/<Fragment data-atom-p/.test(passthrough), ['a <Fragment> is left alone', passthrough].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/<slot data-atom-p/.test(passthrough), ['and so is a <slot />', passthrough].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const el = serializePageMarked(
      parsePage('---\nconst { ...rest } = Astro.props;\n---\n<span {...rest}>x</span>\n').model,
      'src/components/Icon.astro|'
    );
    const comp = serializePageMarked(
      parsePage('---\nconst { ...rest } = Astro.props;\n---\n<Svg {...rest} />\n').model,
      'src/components/Icon.astro|'
    );
    for (const [what, out] of [['an element', el], ['a component', comp]] as const) {
      expect(/data-atom-p=\{\["src\/components\/Icon\.astro\|0", Astro\.props\["data-atom-p"\]\]\.filter\(Boolean\)\.join\(" "\)\}/.test(out), [`${what} that forwards rest props keeps the path that arrived`, out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(el.indexOf('data-atom-p') < el.indexOf('{...rest}'), ['an element writes it before the spread', el].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(comp.indexOf('{...rest}') < comp.indexOf('data-atom-p'), ['a component writes it after', comp].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const nested = serializePageMarked(parsePage('---\n---\n<div><span>x</span></div>\n').model);
    expect(/<span data-atom-p="0\.0">/.test(nested), ['a node that is neither a root nor a spread gets the plain attribute', nested].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what the page reports when only the tags survive', async () => {
    designHash();
    document.body.innerHTML = `
        <!--atom-s:0-->
        <div class="layout">
          <div class="eyebrow" data-atom-p="0.0">stack</div>
          <div class="a" data-atom-p="0.1"><p class="b" data-atom-p="0.1.0">deep</p></div>
          <div class="c" data-atom-p="0.2"><span data-atom-p="0.2">spread onto an inner element</span></div>
          <em data-atom-p="src/components/Icon.astro|0.0 0.3">two files, one element</em>
        </div>
        <!--atom-e:0-->
      `;
    const NO_BOX = { x: 0, y: 0, width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
    Object.defineProperty(window.Element.prototype, 'getBoundingClientRect', { configurable: true, value: function () {
      return { ...NO_BOX, width: 100, height: 20, right: 100, bottom: 20 };
    } });
    Object.defineProperty(window.Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => ({ ...NO_BOX }) });

    const loaded = loadPreload(window);
    const sent = loaded.sent;
    await settle(60);

    loaded.post({ type: 'atom:track', paths: ['0', '0.2'] });
    await settle(20);

    const rendered = sent.filter((m) => m.type === 'atom:rendered-nodes').pop();
    const paths = rendered?.paths || [];
    expect(!!rendered, ['the page reports what rendered', JSON.stringify(sent.map((m) => m.type))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(paths.includes('0'), ['the wrapped node is on the page', JSON.stringify(paths)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    for (const p of ['0.0', '0.1', '0.1.0']) {
      expect(paths.includes(p), [`the tag alone puts ${p} on the page`, JSON.stringify(paths)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(paths.includes('0.3'), ['an element in two namespaces answers to the page', JSON.stringify(paths)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const states = sent.filter((m) => m.type === 'atom:node-states').pop();
    expect(!(states?.hidden || []).length, ['and none of them is called hidden', JSON.stringify(states)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const rects = sent.filter((m) => m.type === 'atom:rects').pop();
    expect((rects?.rects?.['0.2'] || []).length === 1, ['a path on an element and again inside it is one copy', JSON.stringify(rects?.rects?.['0.2'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(JSON.stringify(rects?.classes?.['0.2']) === JSON.stringify([['c']]), ['and its classes are read once, from the outer one', JSON.stringify(rects?.classes?.['0.2'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
