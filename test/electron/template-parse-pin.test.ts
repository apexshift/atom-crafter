// @vitest-environment node

import { parsePage, parseTemplate, type AstroNode } from '../../electron/parse/astroParser.ts';

function numberedIds(nodes: AstroNode[]): number[] {
  const out: number[] = [];
  for (const node of nodes) {
    const match = /^n(\d+)$/.exec(node.id);
    expect(match?.[1]).toBeTruthy();
    out.push(Number(match?.[1]));
    if (Array.isArray(node.children)) out.push(...numberedIds(node.children));
  }
  return out;
}

describe('template parse pin', () => {
  test('ids keep climbing across parses', () => {
    const first = parseTemplate('<p>a</p>');
    const second = parseTemplate('<p>b</p>');
    expect(first.clean).toBe(true);
    expect(second.clean).toBe(true);
    const firstIds = numberedIds(first.nodes);
    const secondIds = numberedIds(second.nodes);
    expect(firstIds.length).toBeGreaterThan(0);
    expect(Math.min(...secondIds)).toBeGreaterThan(Math.max(...firstIds));
  });

  test('the first bail is the one a page reports', () => {
    const unclosedFirst = parsePage('{foo\n<\n');
    expect(unclosedFirst.editable).toBe(false);
    if (unclosedFirst.editable) return;
    expect(unclosedFirst.bail).toEqual({
      what: 'an unclosed { … } expression',
      near: '{foo\n<\n',
    });
  });

  test('a failed conditional probe does not take the page bail', () => {
    const probed = parsePage('{flag && (<div>)}\n<\n');
    expect(probed.editable).toBe(false);
    if (probed.editable) return;
    expect(probed.bail?.what).toBe('a stray < or a <> fragment');
    expect(probed.reason).toContain('line 2');
  });

  test('a clean page after a bail is editable', () => {
    const bad = parsePage('<\n');
    expect(bad.editable).toBe(false);
    const good = parsePage('<p>ok</p>\n');
    expect(good.editable).toBe(true);
  });
});
