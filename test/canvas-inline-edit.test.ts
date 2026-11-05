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

describe('commit round-trip — setNodeInline serialises correctly', () => {
  test('plain text commit updates the .astro source', () => {
    const src = page('<p>Hello</p>');
    const { model: m } = parsePage(src);
    const pNode = m.nodes[0];
    if (!pNode) throw new Error('expected p node');
    const { model: next } = setNodeInline(m as unknown as PageModel, pNode.id, [
      { id: '', kind: 'text', value: 'World' },
    ]);
    const out = serializePage(next as unknown as AstroPageModel);
    expect(out).toContain('<p>World</p>');
  });

  test('idempotent commit — unchanged text round-trips cleanly', () => {
    const src = page('<p>Hello</p>');
    const { model: m } = parsePage(src);
    const pNode = m.nodes[0];
    if (!pNode) throw new Error('expected p node');
    const { model: next } = setNodeInline(m as unknown as PageModel, pNode.id, [
      { id: '', kind: 'text', value: 'Hello' },
    ]);
    const out = serializePage(next as unknown as AstroPageModel);
    expect(out).toContain('<p>Hello</p>');
  });
});
