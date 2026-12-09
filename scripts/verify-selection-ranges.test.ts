// @vitest-environment node
// Every node locateSelection reports for a generated editable page must sit
// inside the file, inside its parent, and on the line of its own opening tag.
//
// Bounds: 80 documents, seed 20261119, nesting depth at most 4, at most 12
// tags. Grammar is lowercase tags, comments, text, `{label}`, and
// `{flag && (<span>in</span>)}`. No components, chunks, markdown, or slots.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { locateSelection } from '../electron-main/parse/astroParser.ts';
import { parsePage } from '../engine/astro/parsePage.ts';
import { childrenOf, type Node } from '../shared/domain/pageNode.ts';

const SEED = 20261119;
const DOCUMENTS = 80;
const MAX_DEPTH = 4;
const MAX_TAGS = 12;

const TAGS = ['div', 'span', 'p', 'section', 'a'] as const;
const VOIDS = ['img', 'br'] as const;

function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  const item = items[Math.floor(rand() * items.length)];
  if (item === undefined) throw new Error('pick from an empty list');
  return item;
}

function element(rand: () => number, budget: number, depth: number): { html: string; used: number } {
  if (budget <= 1 || depth <= 0 || rand() < 0.2) {
    return { html: `<${pick(rand, VOIDS)} />`, used: 1 };
  }
  const tag = pick(rand, TAGS);
  const attr = rand() < 0.5 ? ` class="c${Math.floor(rand() * 8)}"` : '';
  let inner = '';
  let used = 1;
  const kids = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < kids && used < budget; i += 1) {
    const roll = rand();
    if (roll < 0.15) {
      inner += `<!-- n${used} -->`;
    } else if (roll < 0.4) {
      inner += rand() < 0.5 ? ' hello ' : '\n  {label}\n';
    } else if (roll < 0.55) {
      inner += '{flag && (<span>in</span>)}';
      used += 2;
    } else {
      const child = element(rand, budget - used, depth - 1);
      inner += child.html;
      used += child.used;
    }
  }
  return { html: `<${tag}${attr}>${inner}</${tag}>`, used };
}

export function generatedPage(index: number): string {
  const rand = rng(SEED + index);
  const body = element(rand, MAX_TAGS, MAX_DEPTH).html;
  if (rand() < 0.4) return body;
  return `---\nconst label = 'Ada';\nconst flag = true;\n---\n${body}\n`;
}

function everyNode(nodes: Node[] | null | undefined, prefix = ''): { key: string; node: Node }[] {
  if (!Array.isArray(nodes)) return [];
  const out: { key: string; node: Node }[] = [];
  nodes.forEach((node, i) => {
    const key = prefix ? `${prefix}.${i}` : String(i);
    out.push({ key, node });
    out.push(...everyNode(childrenOf(node), key));
  });
  return out;
}

test(`locateSelection ranges hold for ${DOCUMENTS} generated pages`, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'selection-ranges-'));
  const problems: string[] = [];
  let nodesChecked = 0;
  try {
    for (let index = 0; index < DOCUMENTS; index += 1) {
      const source = generatedPage(index);
      const file = path.join(dir, `page-${index}.astro`);
      fs.writeFileSync(file, source);
      const parsed = parsePage(source);
      if (!parsed.editable) {
        problems.push(`page ${index} is not editable:\n${source}`);
        continue;
      }
      const lines = source.split('\n');
      const ranges = new Map<string, { startLine: number; endLine: number }>();

      for (const { key, node } of everyNode(parsed.model.nodes)) {
        const at = locateSelection(file, key);
        const where = `page ${index} ${key} (${node.kind}${node.name ? ` ${node.name}` : ''}${node.value ? ` ${JSON.stringify(node.value)}` : ''})`;
        if (!at) {
          problems.push(`${where}: no location\n${source}`);
          continue;
        }
        if (at.file !== file) problems.push(`${where}: wrong file ${at.file}\n${source}`);
        if (typeof at.startLine !== 'number' || typeof at.endLine !== 'number') {
          problems.push(`${where}: no line range\n${source}`);
          continue;
        }
        nodesChecked += 1;
        if (at.startLine < 1 || at.endLine > lines.length || at.startLine > at.endLine) {
          problems.push(`${where}: range ${at.startLine}-${at.endLine} is outside 1-${lines.length}\n${source}`);
        }
        const parentKey = key.slice(0, key.lastIndexOf('.'));
        const parent = parentKey ? ranges.get(parentKey) : undefined;
        if (parent && (at.startLine < parent.startLine || at.endLine > parent.endLine)) {
          problems.push(`${where}: ${at.startLine}-${at.endLine} escapes parent ${parent.startLine}-${parent.endLine}\n${source}`);
        }
        ranges.set(key, { startLine: at.startLine, endLine: at.endLine });
        if (node.kind === 'element' || node.kind === 'component' || node.kind === 'raw') {
          const line = lines[at.startLine - 1] ?? '';
          if (!line.includes(`<${node.name}`)) {
            problems.push(`${where}: <${node.name}> is not on line ${at.startLine}: ${line}\n${source}`);
          }
        }
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  expect(nodesChecked).toBeGreaterThan(0);
  expect(problems, problems.slice(0, 3).join('\n---\n')).toEqual([]);
});
