// Attributes on <style> and <script>.
// Ported from test/raw-attrs.js — parser via CJS, panel via Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { createRequire } from 'module';
import PropsPanel from '../src/panels/PropsPanel.jsx';

const require = createRequire(import.meta.url);
const { parsePage, serializePage } = require('../electron/astroParser.js') as {
  parsePage: (src: string) => { model: { nodes: any[] } };
  serializePage: (model: any) => string;
};

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const findRaw = (nodes: any[]): any => {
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
      ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 } as DOMRect);
    Range.prototype.getClientRects = () =>
      ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
  });

  test('the file keeps them', () => {
    const START = '---\n---\n<div>\n  <style>\n    .x { color: red }\n  </style>\n</div>\n';
    const model = parsePage(START).model;
    const raw = findRaw(model.nodes);
    check('a bare <style> parses with no attributes', JSON.stringify(raw.props) === '{}', JSON.stringify(raw.props));

    raw.props = {
      'is:global': { type: 'bare' },
      class: { type: 'string', value: 'footer-css' },
      'define:vars': { type: 'expr', value: '{ c }' },
    };
    const out = serializePage(model);
    const tag = out.split('\n').find((l: string) => l.includes('<style')) ?? '';
    check('a bare attribute is written bare', /<style is:global[ >]/.test(tag), tag);
    check('a string attribute is quoted', tag.includes('class="footer-css"'), tag);
    check('an expression keeps its braces', tag.includes('define:vars={{ c }}'), tag);

    const again = findRaw(parsePage(out).model.nodes);
    check('and all three read back', Object.keys(again.props).join(',') === 'is:global,class,define:vars', JSON.stringify(again.props));
    check('bare reads back as bare', again.props['is:global'].type === 'bare', JSON.stringify(again.props['is:global']));
    check('the expression reads back as an expression', again.props['define:vars'].type === 'expr', JSON.stringify(again.props['define:vars']));
    check('and the CSS inside is untouched', again.inner === raw.inner, JSON.stringify(again.inner));

    const sModel = parsePage('---\n---\n<script>console.log(1)</script>\n').model;
    const script = findRaw(sModel.nodes);
    script.props = { 'is:inline': { type: 'bare' }, type: { type: 'string', value: 'module' } };
    const sOut = serializePage(sModel);
    check('a script keeps its attributes too', /<script is:inline type="module">/.test(sOut), sOut.trim());
    const sBack = findRaw(parsePage(sOut).model.nodes);
    check('and they read back', Object.keys(sBack.props).join(',') === 'is:inline,type', JSON.stringify(sBack.props));
    check('with the script body intact', sBack.inner.includes('console.log(1)'), JSON.stringify(sBack.inner));
  });

  const mount = async (node: any) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const set: any[] = [];
    await act(async () => {
      root.render(
        React.createElement(PropsPanel as any, {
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
    check('a bare <style> still offers Attributes', !!m.section(), m.host.textContent!.slice(0, 160));
    const add = m.section()?.querySelector('button');
    check('with something to press to add one', !!add, m.section()?.innerHTML ?? 'no Attributes section at all');
    if (add) {
      await act(async () => { add.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
      check('pressing it opens the attribute editor', !!document.querySelector('.attr-editor'), document.body.innerHTML.slice(-200));
    } else {
      check('pressing it opens the attribute editor', false, 'there was nothing to press');
    }
    check('and Edit code is still offered', m.host.textContent!.includes('Edit code'), m.host.textContent!.slice(0, 200));
    await m.done();
  });

  test('existing attributes are listed', async () => {
    const m = await mount({
      id: 'n2', kind: 'raw', name: 'style',
      props: { 'is:global': { type: 'bare' }, class: { type: 'string', value: 'footer-css' } },
      inner: '.x {}',
    });
    check('existing attributes are listed', m.rows().join(',') === 'is:global,class', JSON.stringify(m.rows()));
    check('including class', m.rows().includes('class'), JSON.stringify(m.rows()));
    await m.done();
  });

  test('a <script> gets the same section', async () => {
    const m = await mount({ id: 'n3', kind: 'raw', name: 'script', props: { 'is:inline': { type: 'bare' } }, inner: 'console.log(1)' });
    check('a <script> gets the same section', !!m.section(), m.host.textContent!.slice(0, 160));
    check('and lists its own', m.rows().join(',') === 'is:inline', JSON.stringify(m.rows()));
    await m.done();
  });
});
