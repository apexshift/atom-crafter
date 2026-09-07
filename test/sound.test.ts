// Interface sound: the note a colour drag plays.
// Ported from test/sound.js — uses Vitest jsdom + React (portal section).

import React from 'react';
import ReactDOM from 'react-dom';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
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
} from '../src/ui/sound.js';
import Select from '../src/style-panel/components/Select.tsx';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

// Enough of Web Audio to build one note and see where it went.
function fakeAudio() {
  const played: number[] = [];
  const tones: { cutoff: number; gain: number; wave: string; attack?: number; decay?: number }[] = [];
  let lastFilter: any = null;
  let lastGain: any = null;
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
        tones.push({ cutoff: lastFilter?.frequency.value, gain: lastGain?.gain.value, wave: osc.type });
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
const noteToneFor = _noteToneFor as (verticalFraction: number | undefined) => { cutoff: number; gain: number; attack: number; decay: number };

const audio = fakeAudio();

beforeAll(() => {
  (window as any).AudioContext = audio.Ctx;
});

afterAll(() => {
  setSoundEnabled(false);
  delete (window as any).AudioContext;
});

describe('sound — muted synth, silent by default', () => {
  describe('off until asked for', () => {
    test('silent by default', () => {
      check('silent by default', soundEnabled() === false);
      for (const f of [0, 0.2, 0.4, 0.6, 0.8, 1]) dragNote(f);
      check('a drag makes no sound while it is off', audio.played.length === 0, String(audio.played.length));
      check(
        'and builds no audio at all — no context, no nodes',
        audio.nodes.oscillators === 0 && audio.nodes.filters === 0,
        JSON.stringify(audio.nodes)
      );
    });
  });

  describe('pitch', () => {
    test('dragging right raises the pitch', () => {
      const across = [0, 0.25, 0.5, 0.75, 1].map(noteHzFor);
      check('dragging right raises the pitch', across.every((hz, i) => i === 0 || hz > across[i - 1]), JSON.stringify(across));
      check('and dragging left lowers it', noteHzFor(0.2) < noteHzFor(0.8));
      check('the left end is the root', Math.round(noteHzFor(0)) === 196, String(noteHzFor(0)));
      check('the right end is two octaves up', Math.round(noteHzFor(1)) === 784, String(noteHzFor(1)));
      check('outside the track is clamped, not extrapolated', noteHzFor(-3) === noteHzFor(0) && noteHzFor(9) === noteHzFor(1));
    });

    test('no two steps are a semitone apart', () => {
      const steps = Array.from({ length: 11 }, (_, i) => noteHzFor(i / 10));
      const ratios = steps.slice(1).map((hz, i) => hz / steps[i]);
      check('no two steps are a semitone apart', ratios.every((r) => r > 1.09), JSON.stringify(ratios.map((r) => r.toFixed(3))));
    });
  });

  describe('on', () => {
    test('the setting turns it on', () => {
      setSoundEnabled(true);
      check('the setting turns it on', soundEnabled() === true);
    });

    test('the first move sounds', () => {
      dragNote(0);
      check('the first move sounds', audio.played.length === 1, JSON.stringify(audio.played));
      check('at the pitch for where it is', audio.played[0] === noteHzFor(0), JSON.stringify(audio.played));
    });

    test('moving within a step does not sound again', async () => {
      const before = audio.played.length;
      for (let i = 0; i < 5; i += 1) {
        await new Promise((r) => setTimeout(r, 40));
        dragNote(0.01 * i);
      }
      check('moving within a step does not sound again', audio.played.length === before, `${audio.played.length - before} extra notes`);
    });

    test('crossing a step sounds it', async () => {
      const before = audio.played.length;
      await new Promise((r) => setTimeout(r, 40));
      dragNote(1);
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.5);
      check('crossing a step sounds it', audio.played.length === before + 2, JSON.stringify(audio.played));
      check(
        'and coming back down is lower than what it left',
        audio.played[audio.played.length - 1] < audio.played[audio.played.length - 2],
        JSON.stringify(audio.played.slice(-2))
      );
    });
  });

  describe('up and down', () => {
    test('muted vs struck', () => {
      const low = noteToneFor(1);
      const high = noteToneFor(0);
      check('the bottom is muted and the top is not', low.cutoff < high.cutoff, `${low.cutoff} vs ${high.cutoff}`);
      check('and quieter with it', low.gain < high.gain, `${low.gain} vs ${high.gain}`);
      check('with a softer attack', low.attack > high.attack, `${low.attack} vs ${high.attack}`);
      check('and a longer, rounder tail', low.decay > high.decay, `${low.decay} vs ${high.decay}`);
      check('the middle is between the two', noteToneFor(0.5).cutoff > low.cutoff && noteToneFor(0.5).cutoff < high.cutoff);
      check('a control with no meaningful height sounds like the middle', noteToneFor(undefined).cutoff === noteToneFor(0.5).cutoff);
    });

    test('moving straight up opens the filter', async () => {
      endDragNotes();
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.5, 1);
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.5, 0);
      const [muted, struck] = audio.tones.slice(-2);
      check('moving up without moving across still sounds', audio.played.slice(-2)[0] === audio.played.slice(-1)[0], JSON.stringify(audio.played.slice(-2)));
      check('and opens the filter as it goes', muted.cutoff < struck.cutoff, `${muted.cutoff} vs ${struck.cutoff}`);
      check('and hits harder', muted.gain < struck.gain, `${muted.gain} vs ${struck.gain}`);
      check('on the one waveform', muted.wave === 'sawtooth' && struck.wave === 'sawtooth', `${muted.wave} / ${struck.wave}`);
    });

    test('mute never shuts below the note', async () => {
      endDragNotes();
      await new Promise((r) => setTimeout(r, 40));
      dragNote(1, 1);
      const topMuted = audio.tones[audio.tones.length - 1];
      check('the highest note still speaks at the most muted end', topMuted.cutoff > noteHzFor(1), `${topMuted.cutoff} for a ${noteHzFor(1)}Hz note`);
      check('the mute never shuts below the note', audio.tones.every((t, i) => t.cutoff > audio.played[i]), JSON.stringify(audio.tones.map((t, i) => [audio.played[i], t.cutoff])));
    });
  });

  describe('graph', () => {
    test('a filter and oscillator per note', () => {
      check('a filter per note — it is what the vertical moves', audio.nodes.filters === audio.played.length, `${audio.nodes.filters} for ${audio.played.length}`);
      check('a note per oscillator', audio.nodes.oscillators === audio.played.length, `${audio.nodes.oscillators} for ${audio.played.length}`);
    });
  });

  describe('off again', () => {
    test('switching it off stops it', async () => {
      setSoundEnabled(false);
      const quiet = audio.played.length;
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.9);
      check('switching it off stops it', audio.played.length === quiet, JSON.stringify(audio.played.slice(quiet)));
    });

    test('a new drag sounds its first step', async () => {
      setSoundEnabled(true);
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.5);
      const atRest = audio.played.length;
      endDragNotes();
      await new Promise((r) => setTimeout(r, 40));
      dragNote(0.5);
      check('a new drag sounds its first step', audio.played.length === atRest + 1);
    });
  });

  describe('click', () => {
    test('a button press sounds darkly', () => {
      endDragNotes();
      const beforeTap = audio.played.length;
      clickNote();
      check('a button press sounds', audio.played.length === beforeTap + 1);
      const tap = audio.tones[audio.tones.length - 1];
      check('darkly', tap.cutoff < noteToneFor(0.5).cutoff, `${tap.cutoff} vs ${noteToneFor(0.5).cutoff}`);
      check('and at the same pitch every time', audio.played[audio.played.length - 1] < noteHzFor(0), String(audio.played[audio.played.length - 1]));
      clickNote();
      clickNote();
      check('every press, with no step to cross first', audio.played.length === beforeTap + 3, String(audio.played.length - beforeTap));
    });

    test('silent when the setting is off', () => {
      setSoundEnabled(false);
      const quietTaps = audio.played.length;
      clickNote();
      check('and silent when the setting is off', audio.played.length === quietTaps);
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
              if ((e.target as Element).closest('button')) heard += 1;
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
      check('a button in the panel reaches the handler', heard === 1, String(heard));
      await press('in-portal');
      check('and so does one in a popover portaled out of it', heard === 2, `${heard} — React would have to bubble the portal to its own tree`);

      await act(async () => { root.unmount(); });
      rootEl.remove();
      elsewhere.remove();
    });
  });

  describe('rows in a list', () => {
    test('each row down is deeper than the one above', () => {
      const menu = 9;
      const down = Array.from({ length: menu }, (_, i) => rowHzFor(i, menu));
      check('each row down the list is deeper than the one above', down.every((hz, i) => i === 0 || hz < down[i - 1]), JSON.stringify(down.map(Math.round)));
      check('the first row is the top of the scale', Math.round(down[0]) === Math.round(noteHzFor(1)), String(down[0]));
      check('and the last is the bottom of it', Math.round(down[menu - 1]) === Math.round(noteHzFor(0)), String(down[menu - 1]));
      check('a list of one sounds its top note', Math.round(rowHzFor(0, 1)) === Math.round(noteHzFor(1)), String(rowHzFor(0, 1)));
      check('a row past the end is the last row', rowHzFor(99, menu) === down[menu - 1] && rowHzFor(-4, menu) === down[0]);
    });

    test('moving onto a row sounds it', async () => {
      endDragNotes();
      await new Promise((r) => setTimeout(r, 40));
      const menu = 9;
      const beforeRows = audio.played.length;
      hoverNote(2, menu);
      check('moving onto a row sounds it', audio.played.length === beforeRows + 1);
      check('at that row\'s pitch', audio.played[audio.played.length - 1] === rowHzFor(2, menu));
      await new Promise((r) => setTimeout(r, 40));
      hoverNote(2, menu);
      check('and staying on it says nothing more', audio.played.length === beforeRows + 1, `${audio.played.length - beforeRows} notes for one row`);
      await new Promise((r) => setTimeout(r, 40));
      hoverNote(5, menu);
      check('moving further down goes deeper', audio.played[audio.played.length - 1] < audio.played[audio.played.length - 2], JSON.stringify(audio.played.slice(-2)));
      const rowTone = audio.tones[audio.tones.length - 1];
      check('a row is played lighter than a drag', rowTone.gain < noteToneFor(0).gain, `${rowTone.gain}`);
    });

    test('rows are silent when the setting is off', async () => {
      setSoundEnabled(false);
      const quietRows = audio.played.length;
      await new Promise((r) => setTimeout(r, 40));
      hoverNote(0, 9);
      check('and rows are silent when the setting is off', audio.played.length === quietRows);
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
      await act(async () => { root.render(React.createElement(Panel)); });

      const triggers = rootEl.querySelectorAll('button, [role="combobox"]');
      await act(async () => {
        triggers[2].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      await act(async () => {});

      const rowEls = [...rootEl.querySelectorAll('[role="option"]')];
      check('the menu opens with its rows', rowEls.length === options.length, String(rowEls.length));

      const beforeHover = audio.played.length;
      await act(async () => {
        rowEls[3].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });
      await act(async () => { await new Promise((r) => setTimeout(r, 90)); });

      check('a row hovered once sounds once', audio.played.length === beforeHover + 1, JSON.stringify(audio.played.slice(beforeHover)));
      check('and not again when the panel re-renders under it', !(audio.played[beforeHover + 1] === audio.played[beforeHover]), JSON.stringify(audio.played.slice(beforeHover)));

      await act(async () => { root.unmount(); });
      rootEl.remove();
    });
  });

  describe('wiring', () => {
    test('the colour drag plays the note', () => {
      const picker = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'components', 'ColorPicker.tsx'), 'utf8');
      check('the colour drag plays the note', /if \(live\) dragNote\(fx, tall \? fy : undefined\)/.test(picker));
      check('and releasing ends the run', /endDragNotes\(\)/.test(picker));
      check('the square is the one that hears its vertical', /const dragSB = useDrag\(.*, true\)/.test(picker) && !/const dragHue = useDrag\(.*, true\)/.test(picker) && !/const dragAlpha = useDrag\(.*, true\)/.test(picker));
    });

    test('the setting is a menu item', () => {
      const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
      check('the setting is a menu item', /label: 'Interface Sounds'/.test(main));
      check('a checkbox, so it reads as a toggle', /type: 'checkbox'/.test(main));
      check('off unless it has been turned on', /SETTINGS_DEFAULTS = \{ sound: false \}/.test(main));
      check('and remembered across launches', /writeSettings\(\)/.test(main) && /settings:get/.test(main));
    });

    test('the menu sounds its highlight', () => {
      const select = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'components', 'Select.tsx'), 'utf8');
      check('the menu sounds its highlight', /hoverNote\(activeIndex, displayed\.length\)/.test(select));
      check('from the highlight itself, so arrowing sounds like hovering', /\[open, activeIndex, displayed\]/.test(select));
      check('but not for the row it opens on', /if \(!placedRef\.current\) \{\s*placedRef\.current = true\s*return\s*\}/.test(select), 'the highlight the menu opens with should not sound');
    });

    test('style panel taps on button press', () => {
      const panel = fs.readFileSync(path.join(ROOT, 'src', 'panels', 'StylePanel.jsx'), 'utf8');
      check('the style panel taps on a button press', /closest\('button'\)/.test(panel) && /clickNote\(\)/.test(panel));
      check('but not on a disabled one', /!button\.disabled/.test(panel));
    });

    test('the app reads and follows the sound setting', () => {
      const app = fs.readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
      check('the app reads it on load', /window\.avb\.settings\?\.\(\)/.test(app));
      check('and follows the menu after that', /onMenu\('sound'/.test(app));
    });
  });
});
