// The settings behind the transform list: origin, backface, and the two perspectives.
// Ported from test/transform-settings.js — helpers imported directly; browser probe skipped.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import {
  parseOrigin, serializeOrigin, originPreset, ORIGIN_PRESETS,
  takeSelfPerspective, withSelfPerspective,
} from '../src/style-panel/lib/transform-settings.js';
import { parseTransforms, serializeTransforms, type Transform } from '../src/style-panel/lib/transform.js';
import { parseHideable, serializeHideable, type Hideable } from '../src/style-panel/lib/hideable.js';
import EffectsSection from '../src/style-panel/EffectsSection.tsx';
import { StylePanelContext } from '../src/style-panel/StylePanelContext.tsx';
describe('transform-settings — origin, backface, and the two perspectives', () => {
  test('reading an origin', () => {
    expect(JSON.stringify(parseOrigin('left top')) === JSON.stringify({ x: '0%', y: '0%', z: '' }), ['left top is the top-left corner', JSON.stringify(parseOrigin('left top'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(originPreset(parseOrigin('0% 0%')) === 0, ['and so is 0% 0%', String(originPreset(parseOrigin('0% 0%')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(originPreset(parseOrigin('0 0')) === 0, ['and so is 0 0', String(originPreset(parseOrigin('0 0')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(JSON.stringify(parseOrigin('top left')) === JSON.stringify({ x: '0%', y: '0%', z: '' }), ['top left is the same corner written backwards', JSON.stringify(parseOrigin('top left'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(originPreset(parseOrigin('right bottom')) === 8, ['right bottom is the far corner', String(originPreset(parseOrigin('right bottom')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(originPreset(parseOrigin('bottom right')) === 8, ['bottom right too', String(originPreset(parseOrigin('bottom right')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(JSON.stringify(parseOrigin('left')) === JSON.stringify({ x: '0%', y: '50%', z: '' }), ['a lone `left` centres the other axis', JSON.stringify(parseOrigin('left'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(JSON.stringify(parseOrigin('top')) === JSON.stringify({ x: '50%', y: '0%', z: '' }), ['a lone `top` sets y, not x', JSON.stringify(parseOrigin('top'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(JSON.stringify(parseOrigin('10px')) === JSON.stringify({ x: '10px', y: '50%', z: '' }), ['a lone length is x', JSON.stringify(parseOrigin('10px'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(originPreset(parseOrigin('')) === 4, ['an empty value is the centre', String(originPreset(parseOrigin('')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(originPreset(parseOrigin('center')) === 4, ['and so is `center`', String(originPreset(parseOrigin('center')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(originPreset(parseOrigin('30% 70%')) === -1, ['an in-between origin matches no dot', String(originPreset(parseOrigin('30% 70%')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(parseOrigin('calc(50% + 10px) 0%').x === 'calc(50% + 10px)', ['a calc keeps its spaces', parseOrigin('calc(50% + 10px) 0%').x].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(parseOrigin('calc(50% + 10px) 0%').y === '0%', ['and the axis after it still reads', parseOrigin('calc(50% + 10px) 0%').y].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(parseOrigin('50% 50% 20px').z === '20px', ['a z origin is kept', JSON.stringify(parseOrigin('50% 50% 20px'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(serializeOrigin(parseOrigin('50% 50% 20px')) === '50% 50% 20px', ['and written back out', serializeOrigin(parseOrigin('50% 50% 20px'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('writing one back', () => {
    expect(serializeOrigin({ x: '0%', y: '100%', z: '' }) === '0% 100%', ['a corner serializes', serializeOrigin({ x: '0%', y: '100%', z: '' })].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(serializeOrigin({ x: '50%', y: '50%', z: '' }) === '', ['the centre serializes to nothing', serializeOrigin({ x: '50%', y: '50%', z: '' })].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(serializeOrigin({ x: '50%', y: '50%', z: '20px' }) === '50% 50% 20px', 'unless it carries a z').toBe(true);
    expect(ORIGIN_PRESETS.every((p, i) => originPreset(parseOrigin(serializeOrigin({ x: p.x, y: p.y, z: '' }) || 'center')) === i), 'every dot round-trips').toBe(true);
  });

  test('lifting the self perspective out', () => {
    const t = takeSelfPerspective('perspective(500px) rotateX(0deg) rotateY(0deg) rotateZ(45deg)');
    expect(t.distance === '500px', ['the distance comes out', t.distance].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(t.rest === 'rotateX(0deg) rotateY(0deg) rotateZ(45deg)', ['and the layers are left behind', t.rest].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(parseTransforms(t.rest).length === 1, ['which still parse as layers', JSON.stringify(parseTransforms(t.rest))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const mid = takeSelfPerspective('translateX(10px) perspective(800px) rotateZ(45deg)');
    expect(mid.distance === '800px', ['one written mid-list is found too', mid.distance].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(mid.rest === 'translateX(10px) rotateZ(45deg)', ['and the layers around it survive', mid.rest].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(takeSelfPerspective('scale3d(2, 2, 1)').distance === '', ['a value with none reports none', takeSelfPerspective('scale3d(2, 2, 1)').distance].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(takeSelfPerspective('scale3d(2, 2, 1)').rest === 'scale3d(2, 2, 1)', 'and hands the value back whole').toBe(true);
    expect(takeSelfPerspective('').distance === '' && takeSelfPerspective('').rest === '', 'an empty value is fine').toBe(true);

    expect(takeSelfPerspective('my-perspective(5px) scale(2)').distance === '', ['a different function keeping the word is left alone', takeSelfPerspective('my-perspective(5px) scale(2)').distance].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const hid = takeSelfPerspective('scale3d(2, 2, 1) /* perspective(900px) */');
    expect(hid.distance === '', ['one inside a hidden layer is not taken', hid.distance].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(hid.rest === 'scale3d(2, 2, 1) /* perspective(900px) */', ['and the comment is left where it was', hid.rest].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('putting it back', () => {
    expect(withSelfPerspective('rotateZ(45deg)', '500px') === 'perspective(500px) rotateZ(45deg)', ['it goes in front', withSelfPerspective('rotateZ(45deg)', '500px')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(withSelfPerspective('', '500px') === 'perspective(500px)', ['on its own when there are no layers', withSelfPerspective('', '500px')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(withSelfPerspective('rotateZ(45deg)', '') === 'rotateZ(45deg)', 'no distance writes nothing extra').toBe(true);
    expect(withSelfPerspective('rotateZ(45deg)', '0') === 'rotateZ(45deg)', ['zero counts as none', withSelfPerspective('rotateZ(45deg)', '0')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(withSelfPerspective('rotateZ(45deg)', '0px') === 'rotateZ(45deg)', 'and so does 0px').toBe(true);

    const allHidden = 'none /* rotateZ(45deg) */';
    expect(withSelfPerspective(allHidden, '500px') === 'perspective(500px) /* rotateZ(45deg) */', ['the all-hidden placeholder gives way to it', withSelfPerspective(allHidden, '500px')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(withSelfPerspective(allHidden, '') === allHidden, ['and comes back when the perspective goes', withSelfPerspective(allHidden, '')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('it survives editing the layers', () => {
    const start = 'perspective(600px) translate3d(10px, 20px, 0px) rotateX(0deg) rotateY(0deg) rotateZ(45deg)';
    const round = (value: string, edit: (rows: Hideable<Transform>[]) => Hideable<Transform>[]) => {
      const { distance, rest } = takeSelfPerspective(value);
      const rows = parseHideable(rest, ' ', parseTransforms);
      return withSelfPerspective(serializeHideable(edit(rows), ' ', serializeTransforms), distance);
    };
    expect(round(start, (r) => [r[1], r[0]]).startsWith('perspective(600px) '), ['it survives a reorder', round(start, (r) => [r[1], r[0]])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(round(start, (r) => r.map((x, i) => (i === 0 ? { ...x, hidden: true } : x))).startsWith('perspective(600px) '), ['it survives hiding a layer', round(start, (r) => r.map((x, i) => (i === 0 ? { ...x, hidden: true } : x)))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(round(start, (r) => r.slice(1)).startsWith('perspective(600px) '), ['it survives removing one', round(start, (r) => r.slice(1))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(round(start, () => []) === 'perspective(600px)', ['it survives removing them all', round(start, () => [])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(round(start, (r) => r.map((x) => ({ ...x, hidden: true }))).startsWith('perspective(600px) /*'), ['it survives hiding them all', round(start, (r) => r.map((x) => ({ ...x, hidden: true })))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const after = round(start, (r) => r);
    expect(after === start, ['and nothing else changed', after].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  const mount = async (decls: Record<string, string>) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const set: [string, string][] = [];
    const cleared: string[] = [];
    const read = (prop: string) =>
      decls[prop] != null
        ? {
            source: 'selected',
            overridden: false,
            contributors: [],
            winner: { selectorText: '.x', value: decls[prop], important: false },
            selectedValue: { value: decls[prop], important: false },
          }
        : undefined;
    const ctx = {
      read,
      busy: false,
      setProp: (prop: string, value: string) => set.push([prop, value]),
      clearProp: (prop: string | string[]) => cleared.push(...(Array.isArray(prop) ? prop : [prop])),
      liveSetProp: () => {},
      onProvenance: () => {},
      onSelectSelector: () => {},
      activeSelector: '',
      sourceSel: null,
      currentBreakpoint: 'xxl',
      effectiveSource: 'embed' as const,
      embedList: [],
    };
    await act(async () => {
      root.render(
        React.createElement(StylePanelContext.Provider, { value: ctx },
          React.createElement(EffectsSection))
      );
    });
    const click = async (el: Element) => {
      await act(async () => {
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
    };
    const type = async (input: HTMLInputElement, text: string) => {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(input, text);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      });
    };
    return {
      host, set, cleared, click, type,
      popup: () => document.querySelector('[aria-label="Transform settings"][role], .embed-editor_tsettings'),
      trigger: () => host.querySelector('button[aria-label="Transform settings"]'),
      done: async () => { await act(async () => root.unmount()); host.remove(); },
    };
  };

  test('the ⋯ button, and what its controls write', async () => {
    const m = await mount({ transform: 'rotateX(0deg) rotateY(0deg) rotateZ(45deg)' });
    expect(!!m.trigger(), ['the transform list has a settings button', m.host.innerHTML.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!document.querySelector('.embed-editor_tsettings'), 'and it is closed to begin with').toBe(true);

    await m.click(m.trigger()!);
    const popup = document.querySelector('.embed-editor_tsettings');
    expect(!!popup, ['pressing it opens the settings', document.body.innerHTML.slice(-300)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    if (popup) {
      const text = popup.textContent || '';
      for (const heading of ['Transform settings', 'Self perspective', 'Children perspective']) {
        expect(text.includes(heading), [`it has a "${heading}" section`, text.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }
      expect(!!popup.querySelector('[aria-label="Backface visibility"]'), 'with a backface control').toBe(true);
      const segs = [...popup.querySelectorAll('[aria-label="Backface visibility"] button')];
      const lit = segs.filter((b) => b.getAttribute('aria-checked') === 'true');
      expect(lit.length === 1, ['with one of its segments lit even though nothing is set', JSON.stringify(segs.map((b) => [b.textContent, b.getAttribute('aria-checked')]))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(lit.length === 1 && (lit[0].textContent || '').trim() === 'Visible', ['and it is Visible, which is what the element actually does', lit.map((b) => b.textContent).join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!!popup.querySelector('[aria-label="Transform origin"]'), 'a transform-origin pad').toBe(true);
      expect(!!popup.querySelector('[aria-label="Perspective origin"]'), 'and a perspective-origin pad').toBe(true);
      expect(popup.querySelectorAll('input[aria-label$="perspective distance"]').length === 2, ['plus both distances', String(popup.querySelectorAll('input[aria-label$="perspective distance"]').length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const pad = popup.querySelector('[aria-label="Transform origin"]')!;
      await m.click(pad.querySelectorAll('button')[0]);
      expect(m.set.some(([p, v]) => p === 'transform-origin' && v === '0% 0%'), ['a pad dot writes transform-origin', JSON.stringify(m.set)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await m.click(pad.querySelectorAll('button')[4]);
      expect(m.cleared.includes('transform-origin'), ['and the centre clears it instead', JSON.stringify(m.cleared)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const hidden = [...popup.querySelectorAll('[aria-label="Backface visibility"] button')].find((b) => (b.textContent || '').trim() === 'Hidden')!;
      await m.click(hidden);
      expect(m.set.some(([p, v]) => p === 'backface-visibility' && v === 'hidden'), ['Hidden writes backface-visibility', JSON.stringify(m.set)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const child = popup.querySelector<HTMLInputElement>('input[aria-label="Children perspective distance"]')!;
      await m.type(child, '500');
      expect(m.set.some(([p, v]) => p === 'perspective' && v === '500px'), ['children perspective writes the property', JSON.stringify(m.set)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!m.set.some(([p, v]) => p === 'transform' && v.includes('perspective')) || m.set.filter(([p]) => p === 'transform').length === 0, ['and never touches the transform', JSON.stringify(m.set.filter(([p]) => p === 'transform'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const self = popup.querySelector<HTMLInputElement>('input[aria-label="Self perspective distance"]')!;
      await m.type(self, '500');
      const wrote = m.set.filter(([p]) => p === 'transform').pop();
      expect(!!wrote, ['self perspective writes into the transform', JSON.stringify(m.set)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!!wrote && wrote[1].startsWith('perspective(500px) '), ['at the front of the list', JSON.stringify(wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!!wrote && wrote[1].includes('rotateZ(45deg)'), ['keeping the layer already there', JSON.stringify(wrote)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    await m.done();
  });

  test('a declared backface lights its own segment', async () => {
    const h = await mount({ transform: 'rotateZ(45deg)', 'backface-visibility': 'hidden' });
    await h.click(h.trigger()!);
    const lit = [...document.querySelectorAll('[aria-label="Backface visibility"] button')]
      .filter((b) => b.getAttribute('aria-checked') === 'true');
    expect(lit.length === 1 && (lit[0].textContent || '').trim() === 'Hidden', ['a declared backface lights its own segment', lit.map((b) => b.textContent).join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await h.done();
  });

  test('adding a layer keeps the self perspective', async () => {
    const e = await mount({ transform: 'perspective(600px) rotateX(0deg) rotateY(0deg) rotateZ(45deg)' });
    expect(e.host.querySelectorAll('.embed-editor_bg-layer').length === 1, ['a self perspective is not a layer in the list', String(e.host.querySelectorAll('.embed-editor_bg-layer').length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await e.click(e.host.querySelector('button[aria-label="Add a transform"]')!);
    const added = e.set.filter(([p]) => p === 'transform').pop();
    expect(!!added && added[1].startsWith('perspective(600px) '), ['adding a layer keeps the self perspective', JSON.stringify(added)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!added && added[1].indexOf('perspective(') === 0, ['and still in front', JSON.stringify(added)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!added && added[1].includes('rotateZ(45deg)'), ['with the layer that was there', JSON.stringify(added)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await e.click(e.trigger()!);
    const field = document.querySelector<HTMLInputElement>('input[aria-label="Self perspective distance"]');
    expect(field && field.value === '600px', ['the popup shows the perspective already set', field && field.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await e.done();
  });

  test.skip('browser probe — needs Electron; jsdom does not compute transform matrices');
});
