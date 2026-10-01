// @vitest-environment jsdom
// CoachMark widget — behaviour through its public interface (#411):
// what renders, which buttons appear per step position, fallback card, null case.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import CoachMark from '../src/ui/CoachMark.tsx';
import type { TourStep } from '../shared/tours/tours.ts';

const MID_STEP: TourStep = {
  target: 'canvas',
  title: 'Your canvas',
  body: 'Click any element to select it.',
  fallback: 'Open a project page.',
};

const LAST_STEP: TourStep = {
  target: 'style-panel',
  title: 'Styling',
  body: 'Shape how things look.',
};

describe('CoachMark', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let anchor: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    anchor = document.createElement('div');
    document.body.appendChild(anchor);
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    anchor.remove();
  });

  const render = (node: React.ReactNode) => act(async () => { root.render(node); });

  test('renders title and body from the supplied TourStep when anchored', async () => {
    await render(
      <CoachMark
        step={MID_STEP}
        stepIndex={1}
        totalSteps={3}
        reference={anchor}
        onPrev={() => {}}
        onNext={() => {}}
        onDismiss={() => {}}
      />,
    );
    expect(document.body.textContent).toContain('Your canvas');
    expect(document.body.textContent).toContain('Click any element to select it.');
  });

  test('Prev button absent on step index 0', async () => {
    await render(
      <CoachMark
        step={MID_STEP}
        stepIndex={0}
        totalSteps={3}
        reference={anchor}
        onPrev={() => {}}
        onNext={() => {}}
        onDismiss={() => {}}
      />,
    );
    const labels = [...document.body.querySelectorAll('button')].map(b => b.textContent);
    expect(labels).not.toContain('← Prev');
    expect(labels).toContain('Next →');
  });

  test('Next button absent on the final step', async () => {
    await render(
      <CoachMark
        step={LAST_STEP}
        stepIndex={2}
        totalSteps={3}
        reference={anchor}
        onPrev={() => {}}
        onNext={() => {}}
        onDismiss={() => {}}
      />,
    );
    const labels = [...document.body.querySelectorAll('button')].map(b => b.textContent);
    expect(labels).not.toContain('Next →');
    expect(labels).toContain('← Prev');
    expect(labels).toContain('Done');
  });

  test('Dismiss (✕) button always present regardless of position', async () => {
    await render(
      <CoachMark
        step={MID_STEP}
        stepIndex={0}
        totalSteps={1}
        reference={anchor}
        onPrev={() => {}}
        onNext={() => {}}
        onDismiss={() => {}}
      />,
    );
    const labels = [...document.body.querySelectorAll('button')].map(b => b.textContent);
    expect(labels).toContain('✕');
  });

  test('fallback card renders (unanchored, centred) when reference is null and fallback provided', async () => {
    await render(
      <CoachMark
        step={MID_STEP}
        stepIndex={0}
        totalSteps={3}
        reference={null}
        fallback="Open a project page to see the canvas."
        onPrev={() => {}}
        onNext={() => {}}
        onDismiss={() => {}}
      />,
    );
    expect(document.body.textContent).toContain('Your canvas');
    expect(document.body.textContent).toContain('Click any element to select it.');
    expect(document.body.textContent).toContain('Open a project page to see the canvas.');
    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
  });

  test('renders nothing when reference is null and no fallback message', async () => {
    await render(
      <CoachMark
        step={MID_STEP}
        stepIndex={0}
        totalSteps={3}
        reference={null}
        onPrev={() => {}}
        onNext={() => {}}
        onDismiss={() => {}}
      />,
    );
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(host.querySelectorAll('button')).toHaveLength(0);
  });

  test('callbacks fire from anchored card', async () => {
    let prevCalled = false;
    let nextCalled = false;
    let dismissCalled = false;
    await render(
      <CoachMark
        step={MID_STEP}
        stepIndex={1}
        totalSteps={3}
        reference={anchor}
        onPrev={() => { prevCalled = true; }}
        onNext={() => { nextCalled = true; }}
        onDismiss={() => { dismissCalled = true; }}
      />,
    );
    const buttons = document.body.querySelectorAll('button');
    const btn = (label: string) =>
      [...buttons].find(b => b.textContent === label)!;

    await act(async () => { btn('← Prev').click(); });
    expect(prevCalled).toBe(true);

    await act(async () => { btn('Next →').click(); });
    expect(nextCalled).toBe(true);

    await act(async () => { btn('✕').click(); });
    expect(dismissCalled).toBe(true);
  });
});
