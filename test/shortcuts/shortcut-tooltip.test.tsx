// @vitest-environment jsdom
// Shortcut tooltip — two-stage hover behaviour (#161).
//
// Tests run through ShortcutTooltip, not through the Tooltip primitive
// directly: the primitive's positioning (coordinates, flip, arrow) is
// Floating UI's own responsibility and unobservable in jsdom.
//
// All assertions are about WHAT renders, never WHEN (no duration checks)
// and never WHERE (no coordinate or middleware checks).

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import ShortcutTooltip from '../../electron-renderer/primitives/shortcuts/ShortcutTooltip.tsx';
import {
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_OPEN_DELAY as OPEN_DELAY,
  TOOLTIP_CLOSE_DELAY as CLOSE_DELAY,
  TOOLTIP_STAGE2_DELAY,
  TOOLTIP_WARMUP_MS,
} from '../../electron-renderer/primitives/ui/tooltipTimings.ts';
import { FloatingDelayGroup } from '../../electron-renderer/primitives/ui/Tooltip.tsx';

// ---------------------------------------------------------------------------
// Bridge stub — ShortcutTooltip reads ipc.platform
// ---------------------------------------------------------------------------
const FAKE_BRIDGE_BASE: Record<string, unknown> = { platform: 'darwin' };
const FAKE_BRIDGE = new Proxy(
  FAKE_BRIDGE_BASE,
  { get: (t, p) => (typeof p === 'string' && p in t ? t[p] : typeof p === 'string' && p.startsWith('on') ? () => () => {} : async () => null) },
);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function queryTooltip() {
  return document.querySelector('.tooltip');
}
function queryLabel() {
  return document.querySelector('.s-tooltip-label');
}
function queryDesc() {
  return document.querySelector('.s-tooltip-desc');
}
function queryKeycap() {
  return document.querySelector('.keycap');
}

async function hover(el: Element) {
  await act(async () => {
    el.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseenter',   { bubbles: true }));
  });
}

async function leave(el: Element) {
  await act(async () => {
    el.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseleave',    { bubbles: true }));
  });
}

async function focus(el: HTMLElement) {
  await act(async () => {
    el.focus();
  });
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('ShortcutTooltip', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('bridge', FAKE_BRIDGE);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await act(async () => { root.unmount(); });
    host.remove();
    vi.unstubAllGlobals();
  });

  const render = (node: React.ReactNode) => act(async () => { root.render(node); });

  // ── unknown id is an error ──────────────────────────────────────────────

  test('unknown command id throws at the component', async () => {
    await expect(
      render(
        <ShortcutTooltip commandId="thisDoesNotExistAnywhere">
          <button>X</button>
        </ShortcutTooltip>
      )
    ).rejects.toThrow(/thisDoesNotExistAnywhere/);
  });

  // ── nothing before the open delay ──────────────────────────────────────

  test('nothing renders before the open delay elapses', async () => {
    await render(
      <ShortcutTooltip commandId="togglePagesPanel">
        <button id="btn">P</button>
      </ShortcutTooltip>
    );

    const btn = document.getElementById('btn')!;
    await hover(btn);

    // Advance by less than the full open delay — tooltip must not appear.
    await act(async () => { vi.advanceTimersByTime(TOOLTIP_OPEN_DELAY - 1); });
    expect(queryTooltip()).toBeNull();
  });

  // ── stage 1 after open delay ────────────────────────────────────────────

  test('label and chips appear after the open delay; description does not', async () => {
    await render(
      <ShortcutTooltip commandId="togglePagesPanel">
        <button id="btn">P</button>
      </ShortcutTooltip>
    );

    const btn = document.getElementById('btn')!;
    await hover(btn);
    await act(async () => { vi.advanceTimersByTime(TOOLTIP_OPEN_DELAY); });

    expect(queryLabel()).not.toBeNull();
    expect(queryKeycap()).not.toBeNull();
    expect(queryDesc()).toBeNull();
  });

  // ── stage 2 after further dwell ─────────────────────────────────────────

  test('description appears after the further dwell; label and chips are unchanged', async () => {
    await render(
      <ShortcutTooltip commandId="togglePagesPanel">
        <button id="btn">P</button>
      </ShortcutTooltip>
    );

    const btn = document.getElementById('btn')!;
    await hover(btn);
    await act(async () => { vi.advanceTimersByTime(TOOLTIP_OPEN_DELAY); });

    const labelNode = queryLabel();
    const keycapNode = queryKeycap();

    await act(async () => { vi.advanceTimersByTime(TOOLTIP_STAGE2_DELAY); });

    expect(queryDesc()).not.toBeNull();
    // Same DOM nodes — growth did not replace stage-1 content.
    expect(queryLabel()).toBe(labelNode);
    expect(queryKeycap()).toBe(keycapNode);
  });

  // ── leaving closes it ───────────────────────────────────────────────────

  test('leaving closes the tooltip', async () => {
    await render(
      <ShortcutTooltip commandId="togglePagesPanel">
        <button id="btn">P</button>
      </ShortcutTooltip>
    );

    const btn = document.getElementById('btn')!;
    await hover(btn);
    await act(async () => { vi.advanceTimersByTime(TOOLTIP_OPEN_DELAY); });
    expect(queryTooltip()).not.toBeNull();

    await leave(btn);
    await act(async () => { vi.advanceTimersByTime(TOOLTIP_OPEN_DELAY); });
    expect(queryTooltip()).toBeNull();
  });

  // ── focus opens expanded immediately ────────────────────────────────────

  test('focus opens the tooltip with the description already present', async () => {
    await render(
      <ShortcutTooltip commandId="togglePagesPanel">
        <button id="btn">P</button>
      </ShortcutTooltip>
    );

    const btn = document.getElementById('btn')!;
    await focus(btn);
    // No timer advance needed — focus opens immediately.
    await act(async () => { vi.advanceTimersByTime(0); });

    expect(queryLabel()).not.toBeNull();
    expect(queryDesc()).not.toBeNull();
  });

  // ── label override ───────────────────────────────────────────────────────

  test('label override replaces the displayed label; keycap is registry-derived', async () => {
    await render(
      <ShortcutTooltip commandId="togglePagesPanel" label="Show Pages">
        <button id="btn">P</button>
      </ShortcutTooltip>
    );

    const btn = document.getElementById('btn')!;
    await hover(btn);
    await act(async () => { vi.advanceTimersByTime(TOOLTIP_OPEN_DELAY); });

    expect(queryLabel()?.textContent).toBe('Show Pages');
    // The keycap chip for togglePagesPanel's binding ('P') must still appear.
    expect(queryKeycap()).not.toBeNull();
    expect(queryKeycap()?.textContent).toBe('P');
  });

  // ── group warm-up ────────────────────────────────────────────────────────

  test('re-entering within the warm-up window opens with no delay', async () => {
    await render(
      <FloatingDelayGroup
        delay={{ open: OPEN_DELAY, close: CLOSE_DELAY }}
        timeoutMs={TOOLTIP_WARMUP_MS}
      >
        <ShortcutTooltip commandId="togglePagesPanel">
          <button id="btn-a">P</button>
        </ShortcutTooltip>
        <ShortcutTooltip commandId="toggleStructurePanel">
          <button id="btn-b">N</button>
        </ShortcutTooltip>
      </FloatingDelayGroup>
    );

    const btnA = document.getElementById('btn-a')!;
    const btnB = document.getElementById('btn-b')!;

    // Open tooltip A.
    await hover(btnA);
    await act(async () => { vi.advanceTimersByTime(OPEN_DELAY); });
    expect(queryTooltip()).not.toBeNull();

    // Leave A — starts warm-up window.
    await leave(btnA);
    await act(async () => { vi.advanceTimersByTime(CLOSE_DELAY); });

    // Immediately hover B within warm-up — should open without full delay.
    await hover(btnB);
    // Advance by only 1ms (far less than OPEN_DELAY).
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(queryTooltip()).not.toBeNull();
  });

  // ── warm-up expires ──────────────────────────────────────────────────────

  test('outside the warm-up window the full open delay applies', async () => {
    await render(
      <FloatingDelayGroup
        delay={{ open: OPEN_DELAY, close: CLOSE_DELAY }}
        timeoutMs={TOOLTIP_WARMUP_MS}
      >
        <ShortcutTooltip commandId="togglePagesPanel">
          <button id="btn-a">P</button>
        </ShortcutTooltip>
        <ShortcutTooltip commandId="toggleStructurePanel">
          <button id="btn-b">N</button>
        </ShortcutTooltip>
      </FloatingDelayGroup>
    );

    const btnA = document.getElementById('btn-a')!;
    const btnB = document.getElementById('btn-b')!;

    // Open A, then leave. Advance close delay first (so React commits open=false
    // and the Tooltip's delay group schedules the warm-up timer),
    // then advance past the warm-up window so the timer fires and group resets.
    await hover(btnA);
    await act(async () => { vi.advanceTimersByTime(OPEN_DELAY); });
    await leave(btnA);
    await act(async () => { vi.advanceTimersByTime(CLOSE_DELAY); });
    await act(async () => { vi.advanceTimersByTime(TOOLTIP_WARMUP_MS + 100); });

    // Now hover B — full delay should apply.
    await hover(btnB);
    await act(async () => { vi.advanceTimersByTime(OPEN_DELAY - 1); });
    expect(queryTooltip()).toBeNull();

    await act(async () => { vi.advanceTimersByTime(1); });
    expect(queryTooltip()).not.toBeNull();
  });
});
