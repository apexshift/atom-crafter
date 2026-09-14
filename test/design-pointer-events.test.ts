// @vitest-environment jsdom
// In design-mode frames, page-level mouse-event handlers are suppressed by
// injecting `pointer-events: none` on every element via avb-design-style.

import fs from 'fs';
import { designHash, loadPreload, PRELOAD } from './loadPreload.ts';

const settle = (ms = 50) => new Promise((r) => setTimeout(r, ms));

describe('design-pointer-events — hover interactions are dead in designer frames', () => {
  beforeAll(async () => {
    designHash();
    document.body.innerHTML = '<div class="menu-trigger">hover me</div>';
    loadPreload(window);
    await settle();
  });

  test('avb-design-style carries pointer-events: none', () => {
    const style = document.getElementById('avb-design-style');
    expect(!!style, 'the design style element is injected').toBe(true);
    expect(
      style?.textContent?.includes('pointer-events: none !important'),
      ['pointer-events: none is in the injected rule', style?.textContent].filter(Boolean).join('\n    ')
    ).toBe(true);
  });

  test('the existing cursor override is still present', () => {
    const style = document.getElementById('avb-design-style');
    expect(
      style?.textContent?.includes('cursor: default !important'),
      ['cursor: default is still in the rule', style?.textContent].filter(Boolean).join('\n    ')
    ).toBe(true);
  });

  test('source: sendStates disables avb-design-style before reading pointerEvents', () => {
    // jsdom does not implement CSS cascade for the `*` universal selector, so
    // we cannot verify the regression behaviourally — a source check documents
    // the invariant instead. In Chromium, `pointer-events: none !important` on
    // `*` would make every element report `pointerEvents === 'none'`, flooding
    // the navigator's inert list unless the sheet is lifted first.
    const source = fs.readFileSync(PRELOAD, 'utf8');
    expect(
      /designStyle[\s\S]{0,40}disabled\s*=\s*true[\s\S]{0,400}pointerEvents/.test(source),
      'avb-design-style is disabled before the pointerEvents read in sendStates'
    ).toBe(true);
  });
});
