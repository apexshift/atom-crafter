// @vitest-environment jsdom
// In design-mode frames, page-level mouse-event handlers are suppressed by
// injecting `pointer-events: none` on every element via avb-design-style.

import { designHash, loadPreload } from './loadPreload.ts';

const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

describe('design-pointer-events — hover interactions are dead in designer frames', () => {
  beforeAll(async () => {
    designHash();
    document.body.innerHTML = '<div class="menu-trigger">hover me</div>';
    loadPreload(window);
    await settle(50);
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
});
