// Attributes on <style> and <script>.
// Ported from test/raw-attrs.js — parser via CJS, panel via Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { createRequire } from 'module';
import PropsPanel from '../../src/panels/PropsPanel.tsx';
import type { PageModel, AstroNode } from '../../electron/parse/astroParser.ts';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(c: unknown): LooseComponent {
  if (typeof c !== 'function') throw new Error('expected component');
  return c as LooseComponent;
}

const require = createRequire(import.meta.url);
type AstroParserModule = {
  parsePage: (src: string) => { model: PageModel };
  serializePage: (model: PageModel) => string;
};
function requireAstroParser(): AstroParserModule {
  const _m = require('../../electron/parse/astroParser.ts');
  if (typeof _m !== 'object') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as AstroParserModule;
}
const { parsePage, serializePage } = requireAstroParser();

const findRaw = (nodes: AstroNode[] | null | undefined): AstroNode | null => {
  for (const n of nodes || []) {
    if (n.kind === 'raw') return n;
    const hit = findRaw(n.children);
    if (hit) return hit;
  }
  return null;
};

describe('raw-attrs — attributes on <style> and <script>', () => {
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

  test('the file keeps them', () => {
    const START = '---\n---\n<div>\n  <style>\n    .x { color: red }\n  </style>\n</div>\n';
    const model = parsePage(START).model;
    const raw = findRaw(model.nodes);
    if (!raw) throw new Error('raw node not found');
    expect(JSON.stringify(raw.props) === '{}', ['a bare <style> parses with no attributes', JSON.stringify(raw.props)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    raw.props = {
      'is:global': { type: 'bare' },
      class: { type: 'string', value: 'footer-css' },
      'define:vars': { type: 'expr', value: '{ c }' },
    };
    const out = serializePage(model);
    const tag = out.split('\n').find((l: string) => l.includes('<style')) ?? '';
    expect(/<style is:global[ >]/.test(tag), ['a bare attribute is written bare', tag].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(tag.includes('class="footer-css"'), ['a string attribute is quoted', tag].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(tag.includes('define:vars={{ c }}'), ['an expression keeps its braces', tag].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const again = findRaw(parsePage(out).model.nodes);
    if (!again) throw new Error('again node not found');
    if (!again.props) throw new Error('again.props not set');
    expect(Object.keys(again.props).join(',') === 'is:global,class,define:vars', ['and all three read back', JSON.stringify(again.props)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(again.props['is:global']?.type === 'bare', ['bare reads back as bare', JSON.stringify(again.props['is:global'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(again.props['define:vars']?.type === 'expr', ['the expression reads back as an expression', JSON.stringify(again.props['define:vars'])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(again.inner === raw.inner, ['and the CSS inside is untouched', JSON.stringify(again.inner)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const sModel = parsePage('---\n---\n<script>console.log(1)</script>\n').model;
    const script = findRaw(sModel.nodes);
    if (!script) throw new Error('script node not found');
    script.props = { 'is:inline': { type: 'bare' }, type: { type: 'string', value: 'module' } };
    const sOut = serializePage(sModel);
    expect(/<script is:inline type="module">/.test(sOut), ['a script keeps its attributes too', sOut.trim()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const sBack = findRaw(parsePage(sOut).model.nodes);
    if (!sBack) throw new Error('sBack node not found');
    if (!sBack.props) throw new Error('sBack.props not set');
    expect(Object.keys(sBack.props).join(',') === 'is:inline,type', ['and they read back', JSON.stringify(sBack.props)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    if (sBack.inner === undefined) throw new Error('sBack.inner not set');
    expect(sBack.inner.includes('console.log(1)'), ['with the script body intact', JSON.stringify(sBack.inner)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  const mount = async (node: AstroNode) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const set: [string, unknown, boolean][] = [];
    await act(async () => {
      root.render(
        React.createElement(asLoose(PropsPanel), {
          node,
          projectPath: '/p',
          onSetProp: (name: string, value: unknown, immediate: boolean) => set.push([name, value, immediate]),
          onSetProps: () => {},
          onRenameProp: () => {},
          onOpenCode: () => {},
          onSetText: () => {},
        })
      );
    });
    return {
      host,
      set,
      root,
      section: () => [...host.querySelectorAll('.props-label-row')].find((r) => r.textContent!.includes('Attributes')),
      rows: () => [...host.querySelectorAll('.attr-row .attr-name')].map((n) => n.textContent),
      done: async () => {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  };

  test('a bare <style> still offers Attributes', async () => {
    const m = await mount({ id: 'n1', kind: 'raw', name: 'style', props: {}, inner: '.x { color: red }' });
    expect(!!m.section(), ['a bare <style> still offers Attributes', m.host.textContent!.slice(0, 160)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const add = m.section()?.querySelector('button');
    expect(!!add, ['with something to press to add one', m.section()?.innerHTML ?? 'no Attributes section at all'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    if (add) {
      await act(async () => { add.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
      expect(!!document.querySelector('.attr-editor'), ['pressing it opens the attribute editor', document.body.innerHTML.slice(-200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    } else {
      expect(false, ['pressing it opens the attribute editor', 'there was nothing to press'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(m.host.textContent!.includes('Edit code'), ['and Edit code is still offered', m.host.textContent!.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('existing attributes are listed', async () => {
    const m = await mount({
      id: 'n2', kind: 'raw', name: 'style',
      props: { 'is:global': { type: 'bare' }, class: { type: 'string', value: 'footer-css' } },
      inner: '.x {}',
    });
    expect(m.rows().join(',') === 'is:global,class', ['existing attributes are listed', JSON.stringify(m.rows())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.rows().includes('class'), ['including class', JSON.stringify(m.rows())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('a <script> gets the same section', async () => {
    const m = await mount({ id: 'n3', kind: 'raw', name: 'script', props: { 'is:inline': { type: 'bare' } }, inner: 'console.log(1)' });
    expect(!!m.section(), ['a <script> gets the same section', m.host.textContent!.slice(0, 160)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(m.rows().join(',') === 'is:inline', ['and lists its own', JSON.stringify(m.rows())].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });
});
