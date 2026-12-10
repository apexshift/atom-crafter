// @vitest-environment jsdom
// Merged Select widget — props-seam tests (#343).
// Covers: selection, keyboard, search, sound scope, live preview, ARIA roles,
// heading rows.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi, beforeAll, afterAll } from 'vitest';

type LooseComponent = React.ComponentType<Record<string, unknown>>;
function asLoose(C: unknown): LooseComponent { if (typeof C !== 'function') throw new Error('expected component'); return C as LooseComponent; }
import Select from '../../electron-renderer/primitives/ui/Select.tsx';
import { SoundHere } from '../../electron-renderer/primitives/ui/soundScope.jsx';
import { setSoundEnabled } from '../../electron-renderer/primitives/ui/sound.js';
import type { SelectOption } from '../../electron-renderer/primitives/ui/Select.tsx';

const settle = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

const OPTIONS: SelectOption<string>[] = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Bravo' },
  { value: 'c', label: 'Charlie' },
];

const OPTIONS_WITH_HEADING: SelectOption<string>[] = [
  { value: 'h1', label: 'Group 1', heading: true },
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Bravo' },
  { value: 'h2', label: 'Group 2', heading: true },
  { value: 'c', label: 'Charlie' },
];

describe('select — merged widget', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
  });

  const render = (node: React.ReactNode) =>
    act(async () => { root.render(node); await settle(20); });

  const trigger = () => host.querySelector<HTMLElement>('[aria-haspopup="listbox"]');
  const popup = () => host.querySelector<HTMLElement>('[role="listbox"]');
  const options = () => [...host.querySelectorAll<HTMLElement>('[role="option"]')];
  const active = () => host.querySelector<HTMLElement>('[data-active="true"]');

  const open = async () => {
    await act(async () => {
      trigger()?.click();
      await settle(20);
    });
  };

  const key = async (k: string, target?: HTMLElement | null) =>
    act(async () => {
      (target ?? trigger())?.dispatchEvent(
        new KeyboardEvent('keydown', { key: k, bubbles: true }),
      );
      await settle(20);
    });

  // ── selection ────────────────────────────────────────────────────────────

  test('clicking the trigger opens the listbox', async () => {
    const onChange = vi.fn();
    await render(React.createElement(Select, { value: 'a', options: OPTIONS, onChange }));
    expect(popup()).toBeNull();
    await open();
    expect(popup()).not.toBeNull();
    expect(popup()?.getAttribute('role')).toBe('listbox');
  });

  test('clicking an option commits it via onChange and closes the menu', async () => {
    const onChange = vi.fn();
    await render(React.createElement(Select, { value: 'a', options: OPTIONS, onChange }));
    await open();
    const opts = options();
    await act(async () => { opts[1]?.click(); await settle(20); });
    expect(onChange).toHaveBeenCalledWith('b');
    expect(popup()).toBeNull();
  });

  test('the selected option has aria-selected="true"', async () => {
    await render(
      React.createElement(Select, { value: 'b', options: OPTIONS, onChange: () => {} }),
    );
    await open();
    const selected = options().filter((o) => o.getAttribute('aria-selected') === 'true');
    expect(selected).toHaveLength(1);
    expect(selected[0].textContent).toContain('Bravo');
  });

  test('trigger reflects the selected value label', async () => {
    await render(
      React.createElement(Select, { value: 'b', options: OPTIONS, onChange: () => {} }),
    );
    expect(trigger()?.textContent).toContain('Bravo');
  });

  test('option icons show on every option and on the trigger for the selected one', async () => {
    const iconOptions: SelectOption<string>[] = OPTIONS.map((o) => ({
      ...o,
      icon: React.createElement('svg', { 'data-icon': o.value }),
    }));
    await render(
      React.createElement(Select, { value: 'b', options: iconOptions, onChange: () => {} }),
    );
    expect(trigger()?.querySelector('[data-icon]')?.getAttribute('data-icon')).toBe('b');
    await open();
    expect(options().map((o) => o.querySelector('[data-icon]')?.getAttribute('data-icon'))).toEqual(['a', 'b', 'c']);
  });

  // ── keyboard ─────────────────────────────────────────────────────────────

  test('ArrowDown on the trigger opens the menu', async () => {
    await render(
      React.createElement(Select, { value: 'a', options: OPTIONS, onChange: () => {} }),
    );
    await key('ArrowDown');
    expect(popup()).not.toBeNull();
  });

  test('ArrowDown / ArrowUp move the active option', async () => {
    const onChange = vi.fn();
    await render(React.createElement(Select, { value: 'a', options: OPTIONS, onChange }));
    await open();
    const listbox = popup();
    await key('ArrowDown', listbox);
    expect(active()?.textContent).toContain('Bravo');
    await key('ArrowDown', listbox);
    expect(active()?.textContent).toContain('Charlie');
    await key('ArrowUp', listbox);
    expect(active()?.textContent).toContain('Bravo');
  });

  test('Enter on the listbox picks the active option', async () => {
    const onChange = vi.fn();
    await render(React.createElement(Select, { value: 'a', options: OPTIONS, onChange }));
    await open();
    const listbox = popup();
    await key('ArrowDown', listbox);
    await key('Enter', listbox);
    expect(onChange).toHaveBeenCalledWith('b');
    expect(popup()).toBeNull();
  });

  test('Escape closes without committing', async () => {
    const onChange = vi.fn();
    await render(React.createElement(Select, { value: 'a', options: OPTIONS, onChange }));
    await open();
    const listbox = popup();
    await key('ArrowDown', listbox);
    await key('Escape', listbox);
    expect(onChange).not.toHaveBeenCalled();
    expect(popup()).toBeNull();
  });

  test('Escape does not bubble to document when popup is open', async () => {
    // Regression: #626 — Escape bubbled past the listbox, reaching the global
    // backOutOfComponent handler and exiting the component edit context.
    const docListener = vi.fn();
    document.addEventListener('keydown', docListener);
    try {
      await render(React.createElement(Select, { value: 'a', options: OPTIONS, onChange: () => {} }));
      await open();
      const listbox = popup();
      await key('Escape', listbox);
      expect(docListener).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', docListener);
    }
  });

  test('Escape does not bubble to document when focus is still on the trigger button (#626 timing gap)', async () => {
    // Regression: #626 — after openMenu() the rAF that moves focus to the listbox
    // has not fired yet, so focus remains on the trigger button. Escape must still
    // be intercepted and must not reach the global backOutOfComponent handler.
    const docListener = vi.fn();
    document.addEventListener('keydown', docListener);
    try {
      await render(React.createElement(Select, { value: 'a', options: OPTIONS, onChange: () => {} }));
      await open();
      // Dispatch Escape on the trigger button (simulates the pre-rAF timing window).
      await key('Escape', trigger());
      expect(docListener).not.toHaveBeenCalled();
      expect(popup()).toBeNull(); // menu should still close
    } finally {
      document.removeEventListener('keydown', docListener);
    }
  });

  test('Tab closes without committing', async () => {
    const onChange = vi.fn();
    await render(React.createElement(Select, { value: 'a', options: OPTIONS, onChange }));
    await open();
    const listbox = popup();
    await key('Tab', listbox);
    expect(onChange).not.toHaveBeenCalled();
    expect(popup()).toBeNull();
  });

  test('Home/End jump to first and last selectable', async () => {
    await render(
      React.createElement(Select, { value: 'b', options: OPTIONS, onChange: () => {} }),
    );
    await open();
    const listbox = popup();
    await key('End', listbox);
    expect(active()?.textContent).toContain('Charlie');
    await key('Home', listbox);
    expect(active()?.textContent).toContain('Alpha');
  });

  test('type-ahead jumps the highlight to the first matching option', async () => {
    await render(
      React.createElement(Select, { value: 'a', options: OPTIONS, onChange: () => {} }),
    );
    await open();
    const listbox = popup();
    await key('c', listbox);
    expect(active()?.textContent).toContain('Charlie');
  });

  // ── headings ─────────────────────────────────────────────────────────────

  test('heading rows have role="presentation" and are not in the options set', async () => {
    await render(
      React.createElement(Select, {
        value: 'a',
        options: OPTIONS_WITH_HEADING,
        onChange: () => {},
      }),
    );
    await open();
    const headings = [...host.querySelectorAll('[role="presentation"]')];
    expect(headings).toHaveLength(2);
    // Only real options appear as role="option"
    expect(options()).toHaveLength(3);
  });

  test('keyboard navigation skips heading rows', async () => {
    await render(
      React.createElement(Select, {
        value: 'b',
        options: OPTIONS_WITH_HEADING,
        onChange: () => {},
      }),
    );
    await open();
    const listbox = popup();
    // Active starts on 'b' (index 2). ArrowDown should land on 'c' (index 4), not heading h2.
    await key('ArrowDown', listbox);
    expect(active()?.textContent).toContain('Charlie');
    // ArrowUp from 'c' (index 4) should go to 'b' (index 2), skipping heading h2.
    await key('ArrowUp', listbox);
    expect(active()?.textContent).toContain('Bravo');
  });

  // ── search ────────────────────────────────────────────────────────────────

  test('searchable=true shows a filter input that narrows options', async () => {
    await render(
      React.createElement(Select, {
        value: 'a',
        options: OPTIONS,
        onChange: () => {},
        searchable: true,
      }),
    );
    await open();
    const searchInput = host.querySelector<HTMLInputElement>('input');
    expect(searchInput).not.toBeNull();

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(searchInput!, 'br');
      searchInput!.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(20);
    });
    expect(options()).toHaveLength(1);
    expect(options()[0].textContent).toContain('Bravo');
  });

  test('searchable=false shows no filter input', async () => {
    await render(
      React.createElement(Select, {
        value: 'a',
        options: OPTIONS,
        onChange: () => {},
        searchable: false,
      }),
    );
    await open();
    expect(host.querySelector('input')).toBeNull();
  });

  // ── ARIA ──────────────────────────────────────────────────────────────────

  test('trigger has aria-haspopup and aria-expanded', async () => {
    await render(
      React.createElement(Select, { value: 'a', options: OPTIONS, onChange: () => {} }),
    );
    expect(trigger()?.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger()?.getAttribute('aria-expanded')).toBe('false');
    await open();
    expect(trigger()?.getAttribute('aria-expanded')).toBe('true');
  });

  test('popup has aria-activedescendant pointing at the active option', async () => {
    await render(
      React.createElement(Select, { value: 'a', options: OPTIONS, onChange: () => {} }),
    );
    await open();
    const listbox = popup()!;
    const activeId = listbox.getAttribute('aria-activedescendant');
    expect(activeId).toBeTruthy();
    const activeEl = document.getElementById(activeId!);
    expect(activeEl?.textContent).toContain('Alpha');
  });

  // ── live preview ─────────────────────────────────────────────────────────

  test('onPreview fires with the option value as the highlight moves', async () => {
    const previewed: Array<string | null> = [];
    await render(
      React.createElement(Select, {
        value: 'a',
        options: OPTIONS,
        onChange: () => {},
        onPreview: (v: string | null) => previewed.push(v),
      }),
    );
    await open();
    const listbox = popup()!;
    await key('ArrowDown', listbox);
    expect(previewed).toContain('b');
  });

  test('onPreview fires null when the menu closes without a pick', async () => {
    const previewed: Array<string | null> = [];
    await render(
      React.createElement(Select, {
        value: 'a',
        options: OPTIONS,
        onChange: () => {},
        onPreview: (v: string | null) => previewed.push(v),
      }),
    );
    await open();
    const listbox = popup()!;
    await key('ArrowDown', listbox); // previews 'b'
    await key('Escape', listbox);
    expect(previewed[previewed.length - 1]).toBeNull();
  });

  test('onPreview fires when the pointer enters an option row', async () => {
    const previewed: Array<string | null> = [];
    await render(
      React.createElement(Select, {
        value: 'a',
        options: OPTIONS,
        onChange: () => {},
        onPreview: (v: string | null) => previewed.push(v),
      }),
    );
    await open();
    const opts = options();
    await act(async () => {
      opts[1]?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }));
      await settle(20);
    });
    expect(previewed).toContain('b');
  });

  test('onPreview is not called when the menu closes via a pick', async () => {
    const previewed: Array<string | null> = [];
    await render(
      React.createElement(Select, {
        value: 'a',
        options: OPTIONS,
        onChange: () => {},
        onPreview: (v: string | null) => previewed.push(v),
      }),
    );
    await open();
    const listbox = popup()!;
    await key('ArrowDown', listbox); // previews 'b'
    await key('Enter', listbox); // picks 'b' — no trailing null
    expect(previewed[previewed.length - 1]).not.toBeNull();
  });

  // ── sound scope ───────────────────────────────────────────────────────────

  describe('sound scope', () => {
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

    beforeAll(() => {
      vi.stubGlobal('AudioContext', audio.Ctx);
    });

    afterAll(() => {
      vi.unstubAllGlobals();
      setSoundEnabled(false);
    });

    const mount = async (inScope: boolean) => {
      const el = React.createElement(asLoose(Select), {
        value: 'a',
        options: OPTIONS,
        onChange: () => {},
      });
      await render(inScope ? React.createElement(SoundHere, null, el) : el);
    };

    // Wait long enough between key presses to clear hoverNote's 25ms floor.
    const down = async () => {
      await settle(40);
      await act(async () => {
        popup()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      });
    };

    test('inside a sound scope, moving the highlight sounds a note', async () => {
      setSoundEnabled(true);
      audio.played.length = 0;
      await mount(true);
      await open();
      expect(audio.played.length).toBe(0); // opening doesn't sound
      await down();
      expect(audio.played.length).toBe(1);
      await down();
      expect(audio.played.length).toBe(2);
      expect(audio.played[1]).toBeLessThan(audio.played[0]); // deeper = lower pitch
    });

    test('outside a sound scope, moving the highlight is silent', async () => {
      setSoundEnabled(true);
      audio.played.length = 0;
      await mount(false);
      await open();
      await down();
      await down();
      expect(audio.played.length).toBe(0);
    });

    test('sound is silent when the setting is off, even inside a scope', async () => {
      setSoundEnabled(false);
      audio.played.length = 0;
      await mount(true);
      await open();
      const listbox = popup()!;
      await key('ArrowDown', listbox);
      expect(audio.played.length).toBe(0);
    });
  });
});
