// Interface sound: the note a colour drag plays.
// Ported from test/sound.js — uses Vitest jsdom + React (portal section).

import React from 'react';
import ReactDOM from 'react-dom';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { afterAll, beforeAll, vi } from 'vitest';
import {
  soundEnabled,
  setSoundEnabled,
  dragNote,
  endDragNotes,
  hoverNote,
  noteHzFor,
  noteToneFor as _noteToneFor,
  rowHzFor,
  clickNote,
} from '../../electron-renderer/primitives/ui/sound.js';
import Select from '../../electron-renderer/primitives/ui/Select.tsx';
import { SoundHere } from '../../electron-renderer/primitives/ui/soundScope.tsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
// Enough of Web Audio to build one note and see where it went.
function fakeAudio() {
  type FakeNode = ReturnType<typeof node>;
  const played: number[] = [];
  const tones: { cutoff: number; gain: number; wave: string; attack?: number; decay?: number }[] = [];
  let lastFilter: FakeNode | null = null;
  let lastGain: FakeNode | null = null;
  const nodes = { oscillators: 0, gains: 0, filters: 0 };

  const node = (kind: string) => ({
    kind,
    connect() {},
    disconnect() {},
    frequency: { value: 0, setValueAtTime(v: number) { this.value = v; } },
    Q: { value: 0, setValueAtTime(v: number) { this.value = v; } },
    gain: {
      value: 0,
      setValueAtTime() {},
      linearRampToValueAtTime(v: number) { this.value = v; },
      exponentialRampToValueAtTime() {},
    },
    type: '',
    start() {},
    stop() {},
  });

  class Ctx {
    state = 'running';
    currentTime = 0;
    destination = node('destination');

    createOscillator() {
      nodes.oscillators += 1;
      const osc = node('oscillator');
      osc.start = () => {
        played.push(osc.frequency.value);
        tones.push({ cutoff: lastFilter?.frequency.value ?? 0, gain: lastGain?.gain.value ?? 0, wave: osc.type });
      };
      return osc;
    }
    createGain() {
      nodes.gains += 1;
      lastGain = node('gain');
      return lastGain;
    }
    createBiquadFilter() {
      nodes.filters += 1;
      lastFilter = node('filter');
      return lastFilter;
    }
    resume() {}
  }

  return { Ctx, played, tones, nodes };
}

// Alias so the name matches the original test's style.
const noteToneFor = _noteToneFor;

const audio = fakeAudio();

beforeAll(() => {
  vi.stubGlobal('AudioContext', audio.Ctx);
});

afterAll(() => {
  setSoundEnabled(false);
  vi.unstubAllGlobals();
});

describe('sound — muted synth, silent by default', () => {
  describe('off until asked for', () => {
    test('silent by default', () => {
      expect(soundEnabled() === false, 'silent by default').toBe(true);
      for (const f of [0, 0.2, 0.4, 0.6, 0.8, 1]) dragNote(f);
      expect(audio.played.length === 0, ['a drag makes no sound while it is off', String(audio.played.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(audio.nodes.oscillators === 0 && audio.nodes.filters === 0, ['and builds no audio at all — no context, no nodes', JSON.stringify(audio.nodes)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('pitch', () => {
    test('dragging right raises the pitch', () => {
      const across = [0, 0.25, 0.5, 0.75, 1].map(noteHzFor);
      expect(across.every((hz, i) => i === 0 || hz > across[i - 1]), ['dragging right raises the pitch', JSON.stringify(across)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(noteHzFor(0.2) < noteHzFor(0.8), 'and dragging left lowers it').toBe(true);
      expect(Math.round(noteHzFor(0)) === 196, ['the left end is the root', String(noteHzFor(0))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(Math.round(noteHzFor(1)) === 784, ['the right end is two octaves up', String(noteHzFor(1))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(noteHzFor(-3) === noteHzFor(0) && noteHzFor(9) === noteHzFor(1), 'outside the track is clamped, not extrapolated').toBe(true);
    });

    test('no two steps are a semitone apart', () => {
      const steps = Array.from({ length: 11 }, (_, i) => noteHzFor(i / 10));
      const ratios = steps.slice(1).map((hz, i) => hz / steps[i]);
      expect(ratios.every((r) => r > 1.09), ['no two steps are a semitone apart', JSON.stringify(ratios.map((r) => r.toFixed(3)))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('on', () => {
    test('the setting turns it on', () => {
      setSoundEnabled(true);
      expect(soundEnabled() === true, 'the setting turns it on').toBe(true);
    });

    test('the first move sounds', () => {
      dragNote(0);
      expect(audio.played.length === 1, ['the first move sounds', JSON.stringify(audio.played)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(audio.played[0] === noteHzFor(0), ['at the pitch for where it is', JSON.stringify(audio.played)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('moving within a step does not sound again', async () => {
      const before = audio.played.length;
      for (let i = 0; i < 5; i += 1) {
        await new Promise((r) => setTimeout(r, 40));
        dragNote(0.01 * i);
      }
      expect(audio.played.length === before, ['moving within a step does not sound again', `${audio.played.length - before} extra notes`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('crossing a step sounds it', async () => {
      const before = audio.played.length;
      await new Promise((r) => setTimeout(r, 40));
      dragNote(1);
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.5);
      expect(audio.played.length === before + 2, ['crossing a step sounds it', JSON.stringify(audio.played)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(audio.played[audio.played.length - 1] < audio.played[audio.played.length - 2], ['and coming back down is lower than what it left', JSON.stringify(audio.played.slice(-2))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('up and down', () => {
    test('muted vs struck', () => {
      const low = noteToneFor(1);
      const high = noteToneFor(0);
      expect(low.cutoff < high.cutoff, ['the bottom is muted and the top is not', `${low.cutoff} vs ${high.cutoff}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(low.gain < high.gain, ['and quieter with it', `${low.gain} vs ${high.gain}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(low.attack > high.attack, ['with a softer attack', `${low.attack} vs ${high.attack}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(low.decay > high.decay, ['and a longer, rounder tail', `${low.decay} vs ${high.decay}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(noteToneFor(0.5).cutoff > low.cutoff && noteToneFor(0.5).cutoff < high.cutoff, 'the middle is between the two').toBe(true);
      expect(noteToneFor(undefined).cutoff === noteToneFor(0.5).cutoff, 'a control with no meaningful height sounds like the middle').toBe(true);
    });

    test('moving straight up opens the filter', async () => {
      endDragNotes();
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.5, 1);
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.5, 0);
      const [muted, struck] = audio.tones.slice(-2);
      expect(audio.played.slice(-2)[0] === audio.played.slice(-1)[0], ['moving up without moving across still sounds', JSON.stringify(audio.played.slice(-2))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(muted.cutoff < struck.cutoff, ['and opens the filter as it goes', `${muted.cutoff} vs ${struck.cutoff}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(muted.gain < struck.gain, ['and hits harder', `${muted.gain} vs ${struck.gain}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(muted.wave === 'sawtooth' && struck.wave === 'sawtooth', ['on the one waveform', `${muted.wave} / ${struck.wave}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('mute never shuts below the note', async () => {
      endDragNotes();
      await new Promise((r) => setTimeout(r, 40));
      dragNote(1, 1);
      const topMuted = audio.tones[audio.tones.length - 1];
      expect(topMuted.cutoff > noteHzFor(1), ['the highest note still speaks at the most muted end', `${topMuted.cutoff} for a ${noteHzFor(1)}Hz note`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(audio.tones.every((t, i) => t.cutoff > audio.played[i]), ['the mute never shuts below the note', JSON.stringify(audio.tones.map((t, i) => [audio.played[i], t.cutoff]))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('graph', () => {
    test('a filter and oscillator per note', () => {
      expect(audio.nodes.filters === audio.played.length, ['a filter per note — it is what the vertical moves', `${audio.nodes.filters} for ${audio.played.length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(audio.nodes.oscillators === audio.played.length, ['a note per oscillator', `${audio.nodes.oscillators} for ${audio.played.length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('off again', () => {
    test('switching it off stops it', async () => {
      setSoundEnabled(false);
      const quiet = audio.played.length;
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.9);
      expect(audio.played.length === quiet, ['switching it off stops it', JSON.stringify(audio.played.slice(quiet))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a new drag sounds its first step', async () => {
      setSoundEnabled(true);
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.5);
      const atRest = audio.played.length;
      endDragNotes();
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.5);
      expect(audio.played.length === atRest + 1, 'a new drag sounds its first step').toBe(true);
    });
  });

  describe('click', () => {
    test('a button press sounds darkly', () => {
      endDragNotes();
      const beforeTap = audio.played.length;
      clickNote();
      expect(audio.played.length === beforeTap + 1, 'a button press sounds').toBe(true);
      const tap = audio.tones[audio.tones.length - 1];
      expect(tap.cutoff < noteToneFor(0.5).cutoff, ['darkly', `${tap.cutoff} vs ${noteToneFor(0.5).cutoff}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(audio.played[audio.played.length - 1] < noteHzFor(0), ['and at the same pitch every time', String(audio.played[audio.played.length - 1])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      clickNote();
      clickNote();
      expect(audio.played.length === beforeTap + 3, ['every press, with no step to cross first', String(audio.played.length - beforeTap)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('silent when the setting is off', () => {
      setSoundEnabled(false);
      const quietTaps = audio.played.length;
      clickNote();
      expect(audio.played.length === quietTaps, 'and silent when the setting is off').toBe(true);
      setSoundEnabled(true);
    });
  });

  describe('portal event bubbling', () => {
    test('a button in a portal reaches the handler', async () => {
      const elsewhere = document.createElement('div');
      elsewhere.id = 'elsewhere';
      const rootEl = document.createElement('div');
      document.body.appendChild(rootEl);
      document.body.appendChild(elsewhere);

      let heard = 0;
      const Popover = () =>
        ReactDOM.createPortal(
          React.createElement('button', { id: 'in-portal' }, 'pick'),
          elsewhere
        );
      const Panel = () =>
        React.createElement(
          'div',
          {
            onClick: (e: React.MouseEvent) => {
              if (e.target instanceof Element && e.target.closest('button')) heard += 1;
            },
          },
          React.createElement('button', { id: 'in-panel' }, 'grid'),
          React.createElement(Popover)
        );

      const root = createRoot(rootEl);
      await act(async () => { root.render(React.createElement(Panel)); });

      const press = (id: string) =>
        act(async () => {
          document.getElementById(id)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

      await press('in-panel');
      expect(heard === 1, ['a button in the panel reaches the handler', String(heard)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await press('in-portal');
      expect(heard === 2, ['and so does one in a popover portaled out of it', `${heard} — React would have to bubble the portal to its own tree`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await act(async () => { root.unmount(); });
      rootEl.remove();
      elsewhere.remove();
    });
  });

  describe('rows in a list', () => {
    test('each row down is deeper than the one above', () => {
      const menu = 9;
      const down = Array.from({ length: menu }, (_, i) => rowHzFor(i, menu));
      expect(down.every((hz, i) => i === 0 || hz < down[i - 1]), ['each row down the list is deeper than the one above', JSON.stringify(down.map(Math.round))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(Math.round(down[0]) === Math.round(noteHzFor(1)), ['the first row is the top of the scale', String(down[0])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(Math.round(down[menu - 1]) === Math.round(noteHzFor(0)), ['and the last is the bottom of it', String(down[menu - 1])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(Math.round(rowHzFor(0, 1)) === Math.round(noteHzFor(1)), ['a list of one sounds its top note', String(rowHzFor(0, 1))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(rowHzFor(99, menu) === down[menu - 1] && rowHzFor(-4, menu) === down[0], 'a row past the end is the last row').toBe(true);
    });

    test('moving onto a row sounds it', async () => {
      endDragNotes();
      await new Promise((r) => setTimeout(r, 40));
      const menu = 9;
      const beforeRows = audio.played.length;
      hoverNote(2, menu);
      expect(audio.played.length === beforeRows + 1, 'moving onto a row sounds it').toBe(true);
      expect(audio.played[audio.played.length - 1] === rowHzFor(2, menu), 'at that row\'s pitch').toBe(true);
      await new Promise((r) => setTimeout(r, 40));
      hoverNote(2, menu);
      expect(audio.played.length === beforeRows + 1, ['and staying on it says nothing more', `${audio.played.length - beforeRows} notes for one row`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      await new Promise((r) => setTimeout(r, 40));
      hoverNote(5, menu);
      expect(audio.played[audio.played.length - 1] < audio.played[audio.played.length - 2], ['moving further down goes deeper', JSON.stringify(audio.played.slice(-2))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const rowTone = audio.tones[audio.tones.length - 1];
      expect(rowTone.gain < noteToneFor(0).gain, ['a row is played lighter than a drag', `${rowTone.gain}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('rows are silent when the setting is off', async () => {
      setSoundEnabled(false);
      const quietRows = audio.played.length;
      await new Promise((r) => setTimeout(r, 40));
      hoverNote(0, 9);
      expect(audio.played.length === quietRows, 'and rows are silent when the setting is off').toBe(true);
      setSoundEnabled(true);
    });
  });

  describe('one note per row — even when siblings re-render', () => {
    test('a row hovered once sounds once', async () => {
      const options = ['Auto', 'Anamorphic', 'Univisium', 'Widescreen', 'Landscape', 'Portrait', 'Square', 'Custom', 'Other']
        .map((label, i) => ({ value: String(i), label }));
      const fresh = () => options.map((o) => ({ ...o }));

      const rootEl = document.createElement('div');
      document.body.appendChild(rootEl);

      const Panel = () => {
        const [tick, setTick] = React.useState(0);
        return React.createElement(
          React.Fragment,
          null,
          React.createElement(Select, { value: '0', options: fresh(), onChange() {}, ariaLabel: 'Position' }),
          React.createElement(Select, { value: '0', options: fresh(), onChange() {}, ariaLabel: 'Overflow' }),
          React.createElement(Select, {
            value: '0',
            options: fresh(),
            onChange() {},
            onPreview() { setTimeout(() => setTick((t) => t + 1), 45); },
            ariaLabel: 'Ratio',
          }),
          React.createElement('span', null, tick)
        );
      };

      const root = createRoot(rootEl);
      await act(async () => { root.render(React.createElement(SoundHere, null, React.createElement(Panel))); });

      const triggers = rootEl.querySelectorAll('button, [role="combobox"]');
      await act(async () => {
        triggers[2].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      await act(async () => {});

      const rowEls = [...rootEl.querySelectorAll('[role="option"]')];
      expect(rowEls.length === options.length, ['the menu opens with its rows', String(rowEls.length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      const beforeHover = audio.played.length;
      await act(async () => {
        rowEls[3].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 90)); });

      expect(audio.played.length === beforeHover + 1, ['a row hovered once sounds once', JSON.stringify(audio.played.slice(beforeHover))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!(audio.played[beforeHover + 1] === audio.played[beforeHover]), ['and not again when the panel re-renders under it', JSON.stringify(audio.played.slice(beforeHover))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

      await act(async () => { root.unmount(); });
      rootEl.remove();
    });
  });

  describe('wiring', () => {
    test('the colour drag plays the note', () => {
      const picker = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'components', 'ColorPicker.tsx'), 'utf8');
      expect(/if \(live\) dragNote\(fx, tall \? fy : undefined\)/.test(picker), 'the colour drag plays the note').toBe(true);
      expect(/endDragNotes\(\)/.test(picker), 'and releasing ends the run').toBe(true);
      expect(/const dragSB = useDrag\(.*, true\)/.test(picker) && !/const dragHue = useDrag\(.*, true\)/.test(picker) && !/const dragAlpha = useDrag\(.*, true\)/.test(picker), 'the square is the one that hears its vertical').toBe(true);
    });

    test('the setting is a menu item', () => {
      const template = fs.readFileSync(path.join(ROOT, 'electron-main', 'app', 'menuTemplate.ts'), 'utf8');
      const main = fs.readFileSync(path.join(ROOT, 'electron-main', 'app', 'main.ts'), 'utf8');
      const settings = fs.readFileSync(path.join(ROOT, 'electron-main', 'app', 'settings.ts'), 'utf8');
      expect(/label: 'Interface Sounds'/.test(template), 'the setting is a menu item').toBe(true);
      expect(/type: 'checkbox'/.test(template), 'a checkbox, so it reads as a toggle').toBe(true);
      expect(/SETTINGS_DEFAULTS: Settings = \{ sound: false \}/.test(settings), 'off unless it has been turned on').toBe(true);
      expect(/writeSettings\(settingsFile\(\), settings\)/.test(main) && /settings:get/.test(main), 'and remembered across launches').toBe(true);
    });

    test('the menu sounds its highlight', () => {
      const select = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'primitives', 'ui', 'Select.tsx'), 'utf8');
      expect(/hoverNote\(activeIndex, displayed\.length\)/.test(select), 'the menu sounds its highlight').toBe(true);
      expect(/open, activeIndex, displayed/.test(select), 'from the highlight itself, so arrowing sounds like hovering').toBe(true);
      expect(/if \(!soundOpenedRef\.current\) \{\s*soundOpenedRef\.current = true\s*return\s*\}/.test(select), ['but not for the row it opens on', 'the highlight the menu opens with should not sound'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('style panel taps on button press', () => {
      const panel = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'StylePanel.tsx'), 'utf8');
      expect(/closest\('button'\)/.test(panel) && /clickNote\(\)/.test(panel), 'the style panel taps on a button press').toBe(true);
      expect(/!button\.disabled/.test(panel), 'but not on a disabled one').toBe(true);
    });

    test('the app reads and follows the sound setting', () => {
      const app = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'App.tsx'), 'utf8');
      // Sound wiring lives with the app-wide shortcut and menu bridges (#706).
      const session = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'app', 'useEditorShortcuts.ts'), 'utf8');
      expect(/ipc\.settings\.get\(\)/.test(app) || /ipc\.settings\.get\(\)/.test(session), 'the app reads it on load').toBe(true);
      expect(/ipc\.menu\.on\(['"]sound['"]/.test(app) || /ipc\.menu\.on\(['"]sound['"]/.test(session), 'and follows the menu after that').toBe(true);
    });
  });
});
