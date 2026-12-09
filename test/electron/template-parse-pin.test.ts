// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveChunks } from '../../electron-main/parse/astroParser.ts';
import { parsePage } from '../../engine/astro/parsePage.ts';
import { parseTemplate } from '../../engine/astro/parseTemplate.ts';
import { childrenOf, nameOf, type Node } from '../../shared/domain/pageNode.ts';

const corpusDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'corpus');

function idsOf(nodes: readonly Node[]): string[] {
  const out: string[] = [];
  for (const node of nodes) {
    out.push(node.id);
    const kids = childrenOf(node);
    if (Array.isArray(kids)) out.push(...idsOf(kids));
  }
  return out;
}

function walk(nodes: readonly Node[]): Node[] {
  const out: Node[] = [];
  for (const node of nodes) {
    out.push(node);
    const kids = childrenOf(node);
    if (Array.isArray(kids)) out.push(...walk(kids));
  }
  return out;
}

function brIds(source: string): string[] {
  const parsed = parseTemplate(source);
  expect(parsed.clean).toBe(true);
  return parsed.nodes.filter((node) => nameOf(node) === 'br').map((node) => node.id);
}

describe('template parse pin', () => {
  test('parsing one template twice returns the same node ids', () => {
    const source = '<p>a <em>b</em></p>\n{flag && <b>x</b>}\n<br/><br/>\n';
    const first = parseTemplate(source);
    const second = parseTemplate(source);
    expect(first.clean).toBe(true);
    expect(second.clean).toBe(true);
    const ids = idsOf(first.nodes);
    expect(ids.length).toBeGreaterThan(0);
    expect(idsOf(second.nodes)).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect(walk(first.nodes).some((node) => node.kind === 'branch')).toBe(true);
  });

  test('a node id follows its position in the source', () => {
    const plain = brIds('<br/><br/>');
    const again = brIds('<br/><br/>');
    const shifted = brIds(' <br/><br/>');
    expect(again).toEqual(plain);
    expect(plain).toHaveLength(2);
    expect(shifted[0]).not.toBe(plain[0]);
    expect(shifted[1]).not.toBe(plain[1]);
  });

  test('parsing one page twice returns the same node ids', () => {
    const source = ['---', 'const flag = true;', '---', '<p>a <em>b</em></p>', '{flag && <b>x</b>}', ''].join('\n');
    const first = parsePage(source);
    const second = parsePage(source);
    expect(first.editable).toBe(true);
    expect(second.editable).toBe(true);
    if (!first.editable || !second.editable) return;
    const ids = idsOf(first.model.nodes);
    expect(idsOf(second.model.nodes)).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect(walk(first.model.nodes).some((node) => node.kind === 'branch')).toBe(true);
  });

  test('every corpus page parses to the same ids twice', () => {
    const names = fs.readdirSync(corpusDir).filter((name) => name.endsWith('.astro')).sort();
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const source = fs.readFileSync(path.join(corpusDir, name), 'utf8');
      const first = parsePage(source);
      const second = parsePage(source);
      expect(second.editable, name).toBe(first.editable);
      if (!first.editable || !second.editable) continue;
      const ids = idsOf(first.model.nodes);
      expect(idsOf(second.model.nodes), name).toEqual(ids);
      expect(new Set(ids).size, name).toBe(ids.length);
    }
  });

  test('the same chunk file included twice keeps distinct stable ids', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-chunk-ids-'));
    try {
      const chunk = '<p>Hi</p>\n';
      fs.writeFileSync(path.join(dir, 'a.html'), chunk);
      fs.writeFileSync(path.join(dir, 'b.html'), chunk);
      const page = [
        '---',
        'import a from "./a.html?raw";',
        'import b from "./b.html?raw";',
        'const main = [a, b].join("");',
        '---',
        '<Fragment set:html={a} />',
        '<Fragment set:html={main} />',
        '',
      ].join('\n');
      const load = () => {
        const parsed = parsePage(page);
        expect(parsed.editable).toBe(true);
        if (!parsed.editable) return [];
        resolveChunks(parsed.model, path.join(dir, 'index.astro'));
        return idsOf(parsed.model.nodes);
      };
      const first = load();
      const second = load();
      expect(first.length).toBeGreaterThan(0);
      expect(second).toEqual(first);
      expect(new Set(first).size).toBe(first.length);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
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
