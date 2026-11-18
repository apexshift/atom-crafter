// @vitest-environment jsdom
// The column grid is painted in the design iframe, where the page's tokens resolve.

import { EVENT } from '../../shared/canvasProtocol.ts';
import { DEFAULT_COLUMN_GUIDES } from '../../shared/columnGuides.ts';
import { paintColumnGuides } from '../../electron/canvas/columnGuidesOverlay.ts';

function page(): Document {
  const doc = document.implementation.createHTMLDocument('page');
  doc.documentElement.classList.add('atomcrafter-designer');
  return doc;
}

describe('column guides in the design iframe', () => {
  test('a frame that is not the designer draws nothing', () => {
    const doc = document.implementation.createHTMLDocument('preview');
    paintColumnGuides(doc, { ...DEFAULT_COLUMN_GUIDES, visible: true });
    expect(doc.querySelector('[aria-label="Column guides"]')).toBeNull();
  });

  test('the designer frame paints the settings, tokens included, and gutters stay clear', () => {
    const doc = page();
    doc.documentElement.style.setProperty('--site-margin', '40px');
    paintColumnGuides(doc, {
      ...DEFAULT_COLUMN_GUIDES,
      visible: true,
      margin: 'var(--site-margin)',
      gutter: '8px',
      numbers: true,
    });
    const grid = doc.querySelector<HTMLElement>('[aria-label="Column guides"]');
    if (!grid) throw new Error('grid missing');
    expect(grid.style.paddingInline).toBe('var(--site-margin)');
    expect(grid.style.maxWidth).toBe('var(--max-width-main)');
    expect(doc.getElementById('atom-column-guides-style')?.textContent ?? '').not.toContain('inset');
    expect(grid.style.gap).toBe('8px');
    expect(grid.style.pointerEvents).toBe('none');
    expect(grid.style.background || grid.style.backgroundColor).toBe('');
    expect(grid.childElementCount).toBe(12);
    expect(grid.querySelector('.column-guides_num')?.textContent).toBe('1');
  });

  test('hiding the guides takes the grid out of the page', () => {
    const doc = page();
    paintColumnGuides(doc, { ...DEFAULT_COLUMN_GUIDES, visible: true });
    paintColumnGuides(doc, { ...DEFAULT_COLUMN_GUIDES, visible: false });
    expect(doc.querySelector('[aria-label="Column guides"]')).toBeNull();
  });

  test('a morph that drops the grid puts it back', () => {
    const doc = page();
    paintColumnGuides(doc, { ...DEFAULT_COLUMN_GUIDES, visible: true, columns: 4 });
    doc.getElementById('atom-column-guides')?.remove();
    doc.dispatchEvent(new Event(EVENT.morphed));
    expect(doc.querySelector('[aria-label="Column guides"]')?.childElementCount).toBe(4);
  });
});
