// What takes the caret.
// Ported from test/focus.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { RatioOtherInput } from '../src/style-panel/SizeSection.tsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('focus — who takes the caret', () => {
  let host: HTMLDivElement;
  let away: HTMLInputElement;

  beforeAll(() => {
    host = document.createElement('div');
    away = document.createElement('input');
    away.id = 'elsewhere';
    document.body.appendChild(away);
    document.body.appendChild(host);
  });

  afterAll(() => {
    host.remove();
    away.remove();
  });

  const show = async (props: Record<string, any> = {}) => {
    const root = createRoot(host);
    await act(async () => {
      root.render(
        React.createElement(RatioOtherInput, {
          value: 'var(--_visual-ratio)',
          busy: false,
          prop: 'aspect-ratio',
          onCommit() {},
          onLiveCommit() {},
          onClear() {},
          ...props,
        })
      );
    });
    await act(async () => {});
    return root;
  };

  const field = () => host.querySelector('input');
  const hasCaret = () => document.activeElement === field();

  test('a field that appeared on its own does not take the caret', async () => {
    away.focus();
    const root = await show({});
    check('a field that appeared on its own does not take the caret', !hasCaret());
    check('and leaves it where it was', document.activeElement === away);
    check('while still showing the value', field()?.value === 'var(--_visual-ratio)', field()?.value);
    await act(async () => { root.unmount(); });
  });

  test('a field that was just chosen takes the caret', async () => {
    away.focus();
    const root = await show({ autoFocus: true });
    check('a field that was just chosen takes the caret', hasCaret());
    check(
      'with its text selected, ready to be typed over',
      field()?.selectionStart === 0 && field()?.selectionEnd === field()?.value.length,
      `${field()?.selectionStart}–${field()?.selectionEnd}`
    );
    await act(async () => { root.unmount(); });
  });

  test('not while the seeding write is still going', async () => {
    away.focus();
    const root = await show({ autoFocus: true, busy: true });
    check('and not while the seeding write is still going', !hasCaret());
    await act(async () => { root.unmount(); });
  });

  test('the field is wrapped in the variable editor', async () => {
    const root = await show({});
    check(
      'the field is wrapped in the variable editor, like its neighbours',
      !!host.querySelector('.embed-editor_varconnect, .u-varconnect, [class*="varconnect"]'),
      host.innerHTML.slice(0, 160)
    );
    await act(async () => { root.unmount(); });
  });

  describe('source checks', () => {
    test('Ratio asks for the caret only when Other was picked', () => {
      const size = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'SizeSection.tsx'), 'utf8');
      check('Ratio asks for the caret only when Other was picked', /autoFocus=\{askedForOther\.current\}/.test(size));
      check('and Image fit only when Custom was', /autoFocus=\{askedForCustom\.current\}/.test(size));
      check('both tell the picker which property they are', /prop="aspect-ratio"/.test(size) && /prop="object-fit"/.test(size));
      check('choosing another option withdraws the request', /askedForOther\.current = false/.test(size) && /askedForCustom\.current = false/.test(size));
    });

    test('no field in the panel focuses itself unasked', () => {
      const panel = path.join(ROOT, 'src', 'style-panel');
      const OPENED_ON_PURPOSE = new Set(['SpacingBox.tsx']);
      const ungated: string[] = [];
      for (const file of fs.readdirSync(panel).filter((f) => f.endsWith('.tsx') && !OPENED_ON_PURPOSE.has(f))) {
        const source = fs.readFileSync(path.join(panel, file), 'utf8');
        for (const effect of source.split('useEffect(').slice(1)) {
          const body = effect.slice(0, effect.indexOf('}, ['));
          if (!/inputRef\.current\?\.focus\(\)/.test(body)) continue;
          if (/wantFocus|autoFocus|didFocus/.test(body)) continue;
          ungated.push(file);
        }
      }
      check('no field in the panel focuses itself unasked', ungated.length === 0, ungated.join(', '));
    });
  });
});
