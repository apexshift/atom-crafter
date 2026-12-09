// @vitest-environment node
// Canvas inline text editing — checkEditable gate and commit round-trip.

import { describe, test, expect } from 'vitest';
import { checkEditable } from '../../electron-renderer/canvas/checkEditable.js';
import type { PageModel, Node } from '../../electron-renderer/page/pageModel.js';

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

import { setNodeInline } from '../../electron-renderer/page/pageModel.js';
import { decodePageModel } from '../../shared/domain/pageModel.ts';

const page = (body: string) => `---\n---\n${body}\n`;

/** The parser's model for `src`; fails the test if it fell back to source only. */
function parseEditable(src: string) {
  const parsed = parsePage(src);
  if (!parsed.editable) throw new Error('expected an editable page');
  return parsed.model;
}

// Commit `inline` into the first top-level node of `body`; return the source.
// The model crosses the process boundary the way the app's does: the renderer
// decodes what the parser produced (page read), and main checks what comes
// back before serialising it (page:write).
function commitInline(body: string, inline: Node[]): string {
  const decoded = decodePageModel(parseEditable(page(body)));
  if (!decoded.model) throw new Error(`parser output did not decode: ${decoded.reason}`);
  const target = decoded.model.nodes[0];
  if (!target) throw new Error('expected a top-level node');
  const { model: next } = setNodeInline(decoded.model, target.id, inline);
  if (!decodePageModel(next).model) throw new Error('page:write would reject the committed model');
  return serializePage(next);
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
    expect(serializePage(parseEditable(src))).toContain('<p>Line one<br />Line two</p>');
  });
});

// ── Seam 4: the overlay label while editing ──────────────────────────────────

import { inlineEditLabel } from '../../electron-renderer/canvas/checkEditable.js';
import { ATOMCRAFTER_CLASSES } from '../../shared/inlineEditTags.js';
import { parsePage } from '../../engine/astro/parsePage.ts';
import { serializePage } from '../../engine/astro/print.ts';

describe('overlay label while editing', () => {
  test('the node being edited keeps its name and appends ": editing"', () => {
    expect(inlineEditLabel('h1', '0', '0')).toBe('h1: editing');
  });

  test('other nodes keep their plain name', () => {
    expect(inlineEditLabel('p', '1', '0')).toBe('p');
  });

  test('no edit in progress — plain name', () => {
    expect(inlineEditLabel('p', '0', null)).toBe('p');
  });

  test('the edit-ring class is filtered from reported classes, so it never becomes the name', () => {
    expect(ATOMCRAFTER_CLASSES.has('atom-edit-active')).toBe(true);
  });
});
