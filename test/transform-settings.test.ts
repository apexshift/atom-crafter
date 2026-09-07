// The settings behind the transform list: origin, backface, and the two perspectives.
// Ported from test/transform-settings.js — helpers imported directly; browser probe skipped.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import {
  parseOrigin, serializeOrigin, originPreset, ORIGIN_PRESETS,
  takeSelfPerspective, withSelfPerspective,
} from '../src/style-panel/lib/transform-settings.js';
import { parseTransforms, serializeTransforms } from '../src/style-panel/lib/transform.js';
import { parseHideable, serializeHideable } from '../src/style-panel/lib/hideable.js';
import EffectsSection from '../src/style-panel/EffectsSection.tsx';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('transform-settings — origin, backface, and the two perspectives', () => {
  test('reading an origin', () => {
    check('left top is the top-left corner', JSON.stringify(parseOrigin('left top')) === JSON.stringify({ x: '0%', y: '0%', z: '' }), JSON.stringify(parseOrigin('left top')));
    check('and so is 0% 0%', originPreset(parseOrigin('0% 0%')) === 0, String(originPreset(parseOrigin('0% 0%'))));
    check('and so is 0 0', originPreset(parseOrigin('0 0')) === 0, String(originPreset(parseOrigin('0 0'))));
    check('top left is the same corner written backwards', JSON.stringify(parseOrigin('top left')) === JSON.stringify({ x: '0%', y: '0%', z: '' }), JSON.stringify(parseOrigin('top left')));
    check('right bottom is the far corner', originPreset(parseOrigin('right bottom')) === 8, String(originPreset(parseOrigin('right bottom'))));
    check('bottom right too', originPreset(parseOrigin('bottom right')) === 8, String(originPreset(parseOrigin('bottom right'))));

    check('a lone `left` centres the other axis', JSON.stringify(parseOrigin('left')) === JSON.stringify({ x: '0%', y: '50%', z: '' }), JSON.stringify(parseOrigin('left')));
    check('a lone `top` sets y, not x', JSON.stringify(parseOrigin('top')) === JSON.stringify({ x: '50%', y: '0%', z: '' }), JSON.stringify(parseOrigin('top')));
    check('a lone length is x', JSON.stringify(parseOrigin('10px')) === JSON.stringify({ x: '10px', y: '50%', z: '' }), JSON.stringify(parseOrigin('10px')));

    check('an empty value is the centre', originPreset(parseOrigin('')) === 4, String(originPreset(parseOrigin(''))));
    check('and so is `center`', originPreset(parseOrigin('center')) === 4, String(originPreset(parseOrigin('center'))));

    check('an in-between origin matches no dot', originPreset(parseOrigin('30% 70%')) === -1, String(originPreset(parseOrigin('30% 70%'))));

    check('a calc keeps its spaces', parseOrigin('calc(50% + 10px) 0%').x === 'calc(50% + 10px)', parseOrigin('calc(50% + 10px) 0%').x);
    check('and the axis after it still reads', parseOrigin('calc(50% + 10px) 0%').y === '0%', parseOrigin('calc(50% + 10px) 0%').y);

    check('a z origin is kept', parseOrigin('50% 50% 20px').z === '20px', JSON.stringify(parseOrigin('50% 50% 20px')));
    check('and written back out', serializeOrigin(parseOrigin('50% 50% 20px')) === '50% 50% 20px', serializeOrigin(parseOrigin('50% 50% 20px')));
  });

  test('writing one back', () => {
    check('a corner serializes', serializeOrigin({ x: '0%', y: '100%', z: '' }) === '0% 100%', serializeOrigin({ x: '0%', y: '100%', z: '' }));
    check('the centre serializes to nothing', serializeOrigin({ x: '50%', y: '50%', z: '' }) === '', serializeOrigin({ x: '50%', y: '50%', z: '' }));
    check('unless it carries a z', serializeOrigin({ x: '50%', y: '50%', z: '20px' }) === '50% 50% 20px');
    check('every dot round-trips', ORIGIN_PRESETS.every((p, i) => originPreset(parseOrigin(serializeOrigin({ x: p.x, y: p.y, z: '' }) || 'center')) === i));
  });

  test('lifting the self perspective out', () => {
    const t = takeSelfPerspective('perspective(500px) rotateX(0deg) rotateY(0deg) rotateZ(45deg)');
    check('the distance comes out', t.distance === '500px', t.distance);
    check('and the layers are left behind', t.rest === 'rotateX(0deg) rotateY(0deg) rotateZ(45deg)', t.rest);
    check('which still parse as layers', parseTransforms(t.rest).length === 1, JSON.stringify(parseTransforms(t.rest)));

    const mid = takeSelfPerspective('translateX(10px) perspective(800px) rotateZ(45deg)');
    check('one written mid-list is found too', mid.distance === '800px', mid.distance);
    check('and the layers around it survive', mid.rest === 'translateX(10px) rotateZ(45deg)', mid.rest);

    check('a value with none reports none', takeSelfPerspective('scale3d(2, 2, 1)').distance === '', takeSelfPerspective('scale3d(2, 2, 1)').distance);
    check('and hands the value back whole', takeSelfPerspective('scale3d(2, 2, 1)').rest === 'scale3d(2, 2, 1)');
    check('an empty value is fine', takeSelfPerspective('').distance === '' && takeSelfPerspective('').rest === '');

    check('a different function keeping the word is left alone', takeSelfPerspective('my-perspective(5px) scale(2)').distance === '', takeSelfPerspective('my-perspective(5px) scale(2)').distance);

    const hid = takeSelfPerspective('scale3d(2, 2, 1) /* perspective(900px) */');
    check('one inside a hidden layer is not taken', hid.distance === '', hid.distance);
    check('and the comment is left where it was', hid.rest === 'scale3d(2, 2, 1) /* perspective(900px) */', hid.rest);
  });

  test('putting it back', () => {
    check('it goes in front', withSelfPerspective('rotateZ(45deg)', '500px') === 'perspective(500px) rotateZ(45deg)', withSelfPerspective('rotateZ(45deg)', '500px'));
    check('on its own when there are no layers', withSelfPerspective('', '500px') === 'perspective(500px)', withSelfPerspective('', '500px'));
    check('no distance writes nothing extra', withSelfPerspective('rotateZ(45deg)', '') === 'rotateZ(45deg)');
    check('zero counts as none', withSelfPerspective('rotateZ(45deg)', '0') === 'rotateZ(45deg)', withSelfPerspective('rotateZ(45deg)', '0'));
    check('and so does 0px', withSelfPerspective('rotateZ(45deg)', '0px') === 'rotateZ(45deg)');

    const allHidden = 'none /* rotateZ(45deg) */';
    check(
      'the all-hidden placeholder gives way to it',
      withSelfPerspective(allHidden, '500px') === 'perspective(500px) /* rotateZ(45deg) */',
      withSelfPerspective(allHidden, '500px')
    );
    check('and comes back when the perspective goes', withSelfPerspective(allHidden, '') === allHidden, withSelfPerspective(allHidden, ''));
  });

  test('it survives editing the layers', () => {
    const start = 'perspective(600px) translate3d(10px, 20px, 0px) rotateX(0deg) rotateY(0deg) rotateZ(45deg)';
    const round = (value: string, edit: (rows: any[]) => any[]) => {
      const { distance, rest } = takeSelfPerspective(value);
      const rows = parseHideable(rest, ' ', parseTransforms);
      return withSelfPerspective(serializeHideable(edit(rows), ' ', serializeTransforms), distance);
    };
    check('it survives a reorder', round(start, (r) => [r[1], r[0]]).startsWith('perspective(600px) '), round(start, (r) => [r[1], r[0]]));
    check('it survives hiding a layer', round(start, (r) => r.map((x, i) => (i === 0 ? { ...x, hidden: true } : x))).startsWith('perspective(600px) '), round(start, (r) => r.map((x, i) => (i === 0 ? { ...x, hidden: true } : x))));
    check('it survives removing one', round(start, (r) => r.slice(1)).startsWith('perspective(600px) '), round(start, (r) => r.slice(1)));
    check('it survives removing them all', round(start, () => []) === 'perspective(600px)', round(start, () => []));
    check('it survives hiding them all', round(start, (r) => r.map((x) => ({ ...x, hidden: true }))).startsWith('perspective(600px) /*'), round(start, (r) => r.map((x) => ({ ...x, hidden: true }))));
    const after = round(start, (r) => r);
    check('and nothing else changed', after === start, after);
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
    await act(async () => {
      root.render(
        React.createElement(EffectsSection as any, {
          read,
          busy: false,
          setProp: (prop: string, value: string) => set.push([prop, value]),
          clearProp: (prop: string | string[]) => cleared.push(...(Array.isArray(prop) ? prop : [prop])),
          liveSetProp: () => {},
          onProvenance: () => {},
          onSelectSelector: () => {},
        })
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
    check('the transform list has a settings button', !!m.trigger(), m.host.innerHTML.slice(0, 200));
    check('and it is closed to begin with', !document.querySelector('.embed-editor_tsettings'));

    await m.click(m.trigger()!);
    const popup = document.querySelector('.embed-editor_tsettings');
    check('pressing it opens the settings', !!popup, document.body.innerHTML.slice(-300));
    if (popup) {
      const text = popup.textContent || '';
      for (const heading of ['Transform settings', 'Self perspective', 'Children perspective']) {
        check(`it has a "${heading}" section`, text.includes(heading), text.slice(0, 200));
      }
      check('with a backface control', !!popup.querySelector('[aria-label="Backface visibility"]'));
      const segs = [...popup.querySelectorAll('[aria-label="Backface visibility"] button')];
      const lit = segs.filter((b) => b.getAttribute('aria-checked') === 'true');
      check('with one of its segments lit even though nothing is set', lit.length === 1, JSON.stringify(segs.map((b) => [b.textContent, b.getAttribute('aria-checked')])));
      check('and it is Visible, which is what the element actually does', lit.length === 1 && (lit[0].textContent || '').trim() === 'Visible', lit.map((b) => b.textContent).join(','));
      check('a transform-origin pad', !!popup.querySelector('[aria-label="Transform origin"]'));
      check('and a perspective-origin pad', !!popup.querySelector('[aria-label="Perspective origin"]'));
      check('plus both distances', popup.querySelectorAll('input[aria-label$="perspective distance"]').length === 2, String(popup.querySelectorAll('input[aria-label$="perspective distance"]').length));

      const pad = popup.querySelector('[aria-label="Transform origin"]')!;
      await m.click(pad.querySelectorAll('button')[0]);
      check('a pad dot writes transform-origin', m.set.some(([p, v]) => p === 'transform-origin' && v === '0% 0%'), JSON.stringify(m.set));

      await m.click(pad.querySelectorAll('button')[4]);
      check('and the centre clears it instead', m.cleared.includes('transform-origin'), JSON.stringify(m.cleared));

      const hidden = [...popup.querySelectorAll('[aria-label="Backface visibility"] button')].find((b) => (b.textContent || '').trim() === 'Hidden')!;
      await m.click(hidden);
      check('Hidden writes backface-visibility', m.set.some(([p, v]) => p === 'backface-visibility' && v === 'hidden'), JSON.stringify(m.set));

      const child = popup.querySelector('input[aria-label="Children perspective distance"]') as HTMLInputElement;
      await m.type(child, '500');
      check('children perspective writes the property', m.set.some(([p, v]) => p === 'perspective' && v === '500px'), JSON.stringify(m.set));
      check('and never touches the transform', !m.set.some(([p, v]) => p === 'transform' && v.includes('perspective')) || m.set.filter(([p]) => p === 'transform').length === 0, JSON.stringify(m.set.filter(([p]) => p === 'transform')));

      const self = popup.querySelector('input[aria-label="Self perspective distance"]') as HTMLInputElement;
      await m.type(self, '500');
      const wrote = m.set.filter(([p]) => p === 'transform').pop();
      check('self perspective writes into the transform', !!wrote, JSON.stringify(m.set));
      check('at the front of the list', !!wrote && wrote[1].startsWith('perspective(500px) '), JSON.stringify(wrote));
      check('keeping the layer already there', !!wrote && wrote[1].includes('rotateZ(45deg)'), JSON.stringify(wrote));
    }
    await m.done();
  });

  test('a declared backface lights its own segment', async () => {
    const h = await mount({ transform: 'rotateZ(45deg)', 'backface-visibility': 'hidden' });
    await h.click(h.trigger()!);
    const lit = [...document.querySelectorAll('[aria-label="Backface visibility"] button')]
      .filter((b) => b.getAttribute('aria-checked') === 'true');
    check('a declared backface lights its own segment', lit.length === 1 && (lit[0].textContent || '').trim() === 'Hidden', lit.map((b) => b.textContent).join(','));
    await h.done();
  });

  test('adding a layer keeps the self perspective', async () => {
    const e = await mount({ transform: 'perspective(600px) rotateX(0deg) rotateY(0deg) rotateZ(45deg)' });
    check('a self perspective is not a layer in the list', e.host.querySelectorAll('.embed-editor_bg-layer').length === 1, String(e.host.querySelectorAll('.embed-editor_bg-layer').length));

    await e.click(e.host.querySelector('button[aria-label="Add a transform"]')!);
    const added = e.set.filter(([p]) => p === 'transform').pop();
    check('adding a layer keeps the self perspective', !!added && added[1].startsWith('perspective(600px) '), JSON.stringify(added));
    check('and still in front', !!added && added[1].indexOf('perspective(') === 0, JSON.stringify(added));
    check('with the layer that was there', !!added && added[1].includes('rotateZ(45deg)'), JSON.stringify(added));

    await e.click(e.trigger()!);
    const field = document.querySelector('input[aria-label="Self perspective distance"]') as HTMLInputElement | null;
    check('the popup shows the perspective already set', field && field.value === '600px', field && field.value);
    await e.done();
  });

  test.skip('browser probe — needs Electron; jsdom does not compute transform matrices');
});
