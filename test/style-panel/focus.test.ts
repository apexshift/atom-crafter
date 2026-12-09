// What takes the caret.
// Ported from test/focus.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { RatioOtherInput } from '../../electron-renderer/features/style-panel/SizeSection.tsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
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

  const show = async (props: Record<string, unknown> = {}) => {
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
    expect(!hasCaret(), 'a field that appeared on its own does not take the caret').toBe(true);
    expect(document.activeElement === away, 'and leaves it where it was').toBe(true);
    expect(field()?.value === 'var(--_visual-ratio)', ['while still showing the value', field()?.value].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('a field that was just chosen takes the caret', async () => {
    away.focus();
    const root = await show({ autoFocus: true });
    expect(hasCaret(), 'a field that was just chosen takes the caret').toBe(true);
    expect(field()?.selectionStart === 0 && field()?.selectionEnd === field()?.value.length, ['with its text selected, ready to be typed over', `${field()?.selectionStart}–${field()?.selectionEnd}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('not while the seeding write is still going', async () => {
    away.focus();
    const root = await show({ autoFocus: true, busy: true });
    expect(!hasCaret(), 'and not while the seeding write is still going').toBe(true);
    await act(async () => { root.unmount(); });
  });

  test('the field is wrapped in the variable editor', async () => {
    const root = await show({});
    expect(!!host.querySelector('.embed-editor_varconnect, .u-varconnect, [class*="varconnect"]'), ['the field is wrapped in the variable editor, like its neighbours', host.innerHTML.slice(0, 160)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await act(async () => { root.unmount(); });
  });

  describe('source checks', () => {
    test('Ratio asks for the caret only when Other was picked', () => {
      const size = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'SizeSection.tsx'), 'utf8');
      expect(/autoFocus=\{askedForOther\.current\}/.test(size), 'Ratio asks for the caret only when Other was picked').toBe(true);
      expect(/autoFocus=\{askedForCustom\.current\}/.test(size), 'and Image fit only when Custom was').toBe(true);
      expect(/prop="aspect-ratio"/.test(size) && /prop="object-fit"/.test(size), 'both tell the picker which property they are').toBe(true);
      expect(/askedForOther\.current = false/.test(size) && /askedForCustom\.current = false/.test(size), 'choosing another option withdraws the request').toBe(true);
    });

    test('no field in the panel focuses itself unasked', () => {
      const panel = path.join(ROOT, 'electron-renderer', 'features', 'style-panel');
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
      expect(ungated.length === 0, ['no field in the panel focuses itself unasked', ungated.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });
});
