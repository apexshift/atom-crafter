// @vitest-environment node
// Canvas inline text editing — checkEditable gate and commit round-trip.

import { describe, test, expect } from 'vitest';
import { checkEditable } from '../src/canvas/checkEditable.js';
import type { PageModel, Node } from '../src/page/pageModel.js';

// Minimal helpers — no parsePage needed for the gate tests.
const model = (nodes: Node[]): PageModel => ({ nodes, imports: [] });
const elem = (name: string, children: Node[] = []): Node => ({
  id: 'e1',
  kind: 'element',
  name,
  children,
});
const text = (value: string): Node => ({ id: 't1', kind: 'text', value });

// ── Seam 1: checkEditable ────────────────────────────────────────────────────

describe('checkEditable — allowlist gate', () => {
  test.each(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'a', 'button', 'li', 'label'])(
    '%s with plain text is editable',
    (tag) => {
      const result = checkEditable(model([elem(tag, [text('Hello')])]), '0');
      expect(result).toEqual({ editable: true });
    },
  );

  test('disallowed tag returns editable: false with reason disallowed-type', () => {
    const result = checkEditable(model([elem('div', [text('Hello')])]), '0');
    expect(result).toEqual({ editable: false, reason: 'disallowed-type' });
  });

  test('path not found returns editable: false with reason disallowed-type', () => {
    const result = checkEditable(model([]), '0');
    expect(result).toEqual({ editable: false, reason: 'disallowed-type' });
  });

  test('namespaced path resolves correctly', () => {
    // Paths like "src/Card.astro|0" — the part after | is the trail.
    const result = checkEditable(model([elem('p', [text('Hello')])]), 'src/Card.astro|0');
    expect(result).toEqual({ editable: true });
  });

  test('expr child returns editable: false with reason expression', () => {
    const expr: Node = { id: 'expr1', kind: 'expr', value: '{title}' };
    const result = checkEditable(model([elem('p', [expr])]), '0');
    expect(result).toEqual({ editable: false, reason: 'expression' });
  });

  test('mixed expr and text children returns editable: false with reason expression', () => {
    const expr: Node = { id: 'expr1', kind: 'expr', value: '{post.body}' };
    const result = checkEditable(model([elem('h1', [text('Hello '), expr])]), '0');
    expect(result).toEqual({ editable: false, reason: 'expression' });
  });
});

// ── Seam 2: commit round-trip ────────────────────────────────────────────────

import { createRequire } from 'module';
const require = createRequire(import.meta.url);

import { setNodeInline } from '../src/page/pageModel.js';
import type { PageModel as AstroPageModel } from '../electron/astroParser.ts';

type AstroParserModule = {
  parsePage: (src: string) => { model: AstroPageModel };
  serializePage: (model: AstroPageModel) => string;
};
function requireAstroParser(): AstroParserModule {
  const m = require('../electron/astroParser.ts');
  if (typeof m !== 'object' || m === null) throw new Error('expected module object');
  return m as AstroParserModule;
}
const { parsePage, serializePage } = requireAstroParser();
const page = (body: string) => `---\n---\n${body}\n`;

// Commit `inline` into the first top-level node of `body`; return the source.
function commitInline(body: string, inline: Node[]): string {
  const { model: m } = parsePage(page(body));
  const target = m.nodes[0];
  if (!target) throw new Error('expected a top-level node');
  const { model: next } = setNodeInline(m as unknown as PageModel, target.id, inline);
  return serializePage(next as unknown as AstroPageModel);
}

describe('commit round-trip — setNodeInline serialises correctly', () => {
  test('plain text commit updates the .astro source', () => {
    const out = commitInline('<p>Hello</p>', [{ id: '', kind: 'text', value: 'World' }]);
    expect(out).toContain('<p>World</p>');
  });

  test('idempotent commit — unchanged text round-trips cleanly', () => {
    const out = commitInline('<p>Hello</p>', [{ id: '', kind: 'text', value: 'Hello' }]);
    expect(out).toContain('<p>Hello</p>');
  });
});

// ── Seam 3: multi-line <br> commit (#662) ────────────────────────────────────

describe('commit round-trip — Shift+Enter <br> line breaks', () => {
  test('text + <br> + text serialises <br /> between the lines', () => {
    // The shape domToNodes produces for "Line one<br>Line two".
    const out = commitInline('<p>Hello</p>', [
      { id: '', kind: 'text', value: 'Line one' },
      { id: '', kind: 'element', name: 'br', props: {}, children: null },
      { id: '', kind: 'text', value: 'Line two' },
    ]);
    expect(out).toContain('<p>Line one<br />Line two</p>');
  });

  test('existing <br /> in source round-trips unchanged', () => {
    const src = page('<p>Line one<br />Line two</p>');
    const { model: m } = parsePage(src);
    expect(serializePage(m)).toContain('<p>Line one<br />Line two</p>');
  });
});

// ── Seam 4: trailing placeholder <br> (#662) ─────────────────────────────────
// Shift+Enter at the end of the content makes the browser add a placeholder
// <br> for the caret, so the DOM ends "Line one<br><br>". Trailing breaks
// render nothing in a block, so the commit drops them all.

import { trimTrailingBreaks } from '../src/canvas/trimTrailingBreaks.js';

describe('trimTrailingBreaks', () => {
  const br = { kind: 'element', name: 'br', props: {}, children: null } as const;
  const t = (value: string) => ({ kind: 'text', value }) as const;

  test('drops the placeholder pair left by Shift+Enter at end of line', () => {
    expect(trimTrailingBreaks([t('Line one'), br, br])).toEqual([t('Line one')]);
  });

  test('keeps a <br> between two lines', () => {
    expect(trimTrailingBreaks([t('Line one'), br, t('Line two')])).toEqual([t('Line one'), br, t('Line two')]);
  });

  test('a lone <br> clears to nothing', () => {
    expect(trimTrailingBreaks([br])).toEqual([]);
  });

  test('no breaks — unchanged', () => {
    expect(trimTrailingBreaks([t('Hello')])).toEqual([t('Hello')]);
  });
});
