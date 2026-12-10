// Which panels answer with a sound.
// Ported from test/panel-sound.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import Select from '../../electron-renderer/primitives/ui/Select.jsx';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }
import { SoundHere } from '../../electron-renderer/primitives/ui/soundScope.jsx';
import { setSoundEnabled } from '../../electron-renderer/primitives/ui/sound.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
function fakeAudio() {
  const played: number[] = [];
  const param = () => ({
    value: 0,
    setValueAtTime(v: number) { this.value = v; },
    linearRampToValueAtTime(v: number) { this.value = v; },
    exponentialRampToValueAtTime(v: number) { this.value = v; },
  });
  const node = () => ({
    connect() {},
    disconnect() {},
    frequency: param(),
    gain: param(),
    Q: param(),
    type: '',
  });
  class Ctx {
    currentTime = 0;
    destination = {};
    state = 'running';
    createOscillator() {
      const base = node();
      const osc = {
        ...base,
        stop() {},
        start() { played.push(osc.frequency.value); },
      };
      return osc;
    }
    createGain() { return node(); }
    createBiquadFilter() { return node(); }
    resume() {}
  }
  return { Ctx, played };
}

const audio = fakeAudio();

const OPTIONS = [
  { value: 'a', label: 'One' },
  { value: 'b', label: 'Two' },
  { value: 'c', label: 'Three' },
];

describe('panel-sound — which panels answer with a sound', () => {
  let rootEl: HTMLDivElement;

  beforeAll(() => {
    vi.stubGlobal('AudioContext', audio.Ctx);
    rootEl = document.createElement('div');
    rootEl.id = 'root';
    document.body.appendChild(rootEl);
  });

  afterAll(async () => {
    rootEl.remove();
    setSoundEnabled(false);
    vi.unstubAllGlobals();
  });

  const mount = async (inScope: boolean) => {
    const host = document.createElement('div');
    rootEl.appendChild(host);
    const root = createRoot(host);
    const field = React.createElement(asLoose(Select), { value: 'a', options: OPTIONS, onChange: () => {} });
    await act(async () => {
      root.render(inScope ? React.createElement(SoundHere, null, field) : field);
    });
    const trigger = () => host.querySelector<HTMLElement>('[aria-haspopup="listbox"]')!;
    const listbox = () => host.querySelector<HTMLElement>('[role="listbox"]')!;
    const rows = () => [...document.querySelectorAll('.u-select-option')];
    return {
      host,
      rows,
      open: async () => {
        await act(async () => {
          trigger().dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
      },
      down: async () => {
        await new Promise((r) => setTimeout(r, 40));
        await act(async () => {
          listbox().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        });
      },
      done: async () => { await act(async () => { root.unmount(); }); host.remove(); },
    };
  };

  test('a menu in a panel is silent while the setting is off', async () => {
    setSoundEnabled(false);
    audio.played.length = 0;
    const m = await mount(true);
    await m.open();
    await m.down();
    expect(audio.played.length === 0, ['a menu in a panel is silent while the setting is off', String(audio.played.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('inside a sound scope — moving the highlight sounds', async () => {
    setSoundEnabled(true);
    audio.played.length = 0;
    const m = await mount(true);
    await m.open();
    expect(m.rows().length === 3, ['the menu opened', String(m.rows().length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(audio.played.length === 0, ['opening it says nothing', JSON.stringify(audio.played)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.down();
    expect(audio.played.length === 1, ['moving the highlight sounds a note', JSON.stringify(audio.played)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.down();
    expect(audio.played.length === 2, ['and the next row another', JSON.stringify(audio.played)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(audio.played[1] < audio.played[0], ['deeper down the list, deeper the note', JSON.stringify(audio.played)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  test('outside a scope — dropdown stays quiet', async () => {
    audio.played.length = 0;
    const m = await mount(false);
    await m.open();
    await m.down();
    await m.down();
    expect(audio.played.length === 0, ['a dropdown outside the panels stays quiet', JSON.stringify(audio.played)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await m.done();
  });

  describe('source checks', () => {
    const read = (...p: string[]) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

    test('the settings panel taps and is a sound scope', () => {
      const props = read('electron-renderer', 'features', 'props', 'PropsPanel.tsx');
      expect(/closest\('button'\)/.test(props) && /clickNote\(\)/.test(props), 'the settings panel taps on a button press').toBe(true);
      expect(/!button\.disabled/.test(props), 'but not on a disabled one').toBe(true);
      expect(/<SoundHere>/.test(props), ['and it is a sound scope', 'its dropdowns would be silent'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('the style panel is a sound scope', () => {
      const style = read('electron-renderer', 'features', 'style-panel', 'StylePanel.tsx');
      expect(/<SoundHere>/.test(style), 'so is the style panel').toBe(true);
    });

    test('nothing else is a sound scope', () => {
      const scopes = ['app/App.tsx', 'features/pages/PagesPanel.tsx', 'features/terminal/TerminalDock.tsx', 'app/welcome/WelcomeScreen.tsx']
        .filter((f) => /<SoundHere>/.test(read('electron-renderer', ...f.split('/'))));
      expect(scopes.length === 0, ['and nothing else is', scopes.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });
});
