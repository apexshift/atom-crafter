// Which panels answer with a sound.
// Ported from test/panel-sound.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import Dropdown from '../src/ui/Dropdown.jsx';
import { SoundHere } from '../src/ui/soundScope.jsx';
import { setSoundEnabled } from '../src/ui/sound.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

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
      const osc = { ...node(), stop() {}, start() {} } as any;
      osc.start = () => played.push(osc.frequency.value);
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
    (window as any).AudioContext = audio.Ctx;
    rootEl = document.createElement('div');
    rootEl.id = 'root';
    document.body.appendChild(rootEl);
  });

  afterAll(async () => {
    rootEl.remove();
    setSoundEnabled(false);
    delete (window as any).AudioContext;
  });

  const mount = async (inScope: boolean) => {
    const host = document.createElement('div');
    rootEl.appendChild(host);
    const root = createRoot(host);
    const field = React.createElement(Dropdown, { value: 'a', options: OPTIONS, onChange: () => {} });
    await act(async () => {
      root.render(inScope ? React.createElement(SoundHere, null, field) : field);
    });
    const trigger = () => host.querySelector('.dd-trigger') as HTMLElement;
    const rows = () => [...document.querySelectorAll('.dd-option')];
    return {
      host,
      rows,
      open: async () => {
        await act(async () => {
          trigger().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          trigger().dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
      },
      down: async () => {
        await new Promise((r) => setTimeout(r, 40));
        await act(async () => {
          trigger().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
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
    check('a menu in a panel is silent while the setting is off', audio.played.length === 0, String(audio.played.length));
    await m.done();
  });

  test('inside a sound scope — moving the highlight sounds', async () => {
    setSoundEnabled(true);
    audio.played.length = 0;
    const m = await mount(true);
    await m.open();
    check('the menu opened', m.rows().length === 3, String(m.rows().length));
    check('opening it says nothing', audio.played.length === 0, JSON.stringify(audio.played));
    await m.down();
    check('moving the highlight sounds a note', audio.played.length === 1, JSON.stringify(audio.played));
    await m.down();
    check('and the next row another', audio.played.length === 2, JSON.stringify(audio.played));
    check('deeper down the list, deeper the note', audio.played[1] < audio.played[0], JSON.stringify(audio.played));
    await m.done();
  });

  test('outside a scope — dropdown stays quiet', async () => {
    audio.played.length = 0;
    const m = await mount(false);
    await m.open();
    await m.down();
    await m.down();
    check('a dropdown outside the panels stays quiet', audio.played.length === 0, JSON.stringify(audio.played));
    await m.done();
  });

  describe('source checks', () => {
    const read = (...p: string[]) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

    test('the settings panel taps and is a sound scope', () => {
      const props = read('src', 'panels', 'PropsPanel.jsx');
      check('the settings panel taps on a button press', /closest\('button'\)/.test(props) && /clickNote\(\)/.test(props));
      check('but not on a disabled one', /!button\.disabled/.test(props));
      check('and it is a sound scope', /<SoundHere>/.test(props), 'its dropdowns would be silent');
    });

    test('the style panel is a sound scope', () => {
      const style = read('src', 'panels', 'StylePanel.jsx');
      check('so is the style panel', /<SoundHere>/.test(style));
    });

    test('nothing else is a sound scope', () => {
      const scopes = ['App.jsx', 'panels/PagesPanel.jsx', 'panels/TerminalDock.jsx', 'panels/WelcomeScreen.jsx']
        .filter((f) => /<SoundHere>/.test(read('src', ...f.split('/'))));
      check('and nothing else is', scopes.length === 0, scopes.join(', '));
    });
  });
});
