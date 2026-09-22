// @vitest-environment node
// Selection → source location.
//
// .atomcrafter/selection.json (and ⇧⌘C) hand an AI agent a `file:line-range` for
// whatever the canvas has selected. A wrong range is worse than none: the agent
// edits confidently, in the wrong place. So rather than hand-written line
// numbers, this checks invariants that must hold for EVERY node of every
// corpus fixture:
//
//   1. every node path resolves to a range
//   2. the range is inside the file, and start <= end
//   3. a child's range sits inside its parent's
//   4. the tag is really at the line we point at
//
// Together those pin the range to the right markup: (4) proves the start line
// is the node's own opening tag, (3) proves the end line didn't run past it.

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { parsePage, locateSelection } = require('../electron/astroParser.ts') as {
  parsePage: (src: string) => { editable: boolean; model: any };
  locateSelection: (
    file: string,
    key: string
  ) => { file: string; startLine?: number; endLine?: number } | null;
};

const CORPUS_DIR = path.join(__dirname, 'corpus');

const fixtures = fs
  .readdirSync(CORPUS_DIR)
  .filter((f) => f.endsWith('.astro'))
  .sort()
  .map((name) => ({ name, file: path.join(CORPUS_DIR, name) }))
  .filter(({ file }) => parsePage(fs.readFileSync(file, 'utf8')).editable);

// Every node in the tree, as {path, node} pairs keyed the way the canvas is.
function everyNode(nodes: any[], prefix = ''): { key: string; node: any }[] {
  const out: { key: string; node: any }[] = [];
  nodes.forEach((node, i) => {
    const key = prefix ? `${prefix}.${i}` : String(i);
    out.push({ key, node });
    if (Array.isArray(node.children)) out.push(...everyNode(node.children, key));
  });
  return out;
}

describe('locateSelection', () => {
  for (const { name, file } of fixtures) {
    test(name, () => {
      const source = fs.readFileSync(file, 'utf8');
      const lines = source.split('\n');
      const model = parsePage(source).model;
      const ranges = new Map<string, { startLine?: number; endLine?: number }>();

      for (const { key, node } of everyNode(model.nodes)) {
        const at = locateSelection(file, key);
        expect(at, `${key}: no location`).toBeTruthy();
        expect(at!.file, `${key}: wrong file`).toBe(file);
        expect(typeof at!.startLine, `${key} (${node.kind}): no line range`).toBe('number');

        expect(at!.startLine! >= 1, `${key}: line ${at!.startLine} before the file`).toBe(true);
        expect(at!.endLine! <= lines.length, `${key}: line ${at!.endLine} past the file`).toBe(true);
        expect(at!.startLine! <= at!.endLine!, `${key}: inverted range`).toBe(true);

        const parent = ranges.get(key.slice(0, key.lastIndexOf('.')));
        if (parent) {
          expect(
            at!.startLine! >= parent.startLine! && at!.endLine! <= parent.endLine!,
            `${key}: ${at!.startLine}-${at!.endLine} escapes its parent's ${parent.startLine}-${parent.endLine}`
          ).toBe(true);
        }
        ranges.set(key, at!);

        if (node.kind === 'element' || node.kind === 'component' || node.kind === 'raw') {
          expect(
            lines[at!.startLine! - 1].includes(`<${node.name}`),
            `${key}: <${node.name}> is not on line ${at!.startLine}: ${lines[at!.startLine! - 1]}`
          ).toBe(true);
        }
      }
    });
  }

  test('the frontmatter block is the file up to its closing ---', () => {
    const file = fixtures.map((f) => f.file).find((f) => fs.readFileSync(f, 'utf8').startsWith('---'));
    const lines = fs.readFileSync(file!, 'utf8').split('\n');
    const at = locateSelection(file!, 'frontmatter');
    expect(at!.startLine).toBe(1);
    expect(lines[at!.endLine! - 1].trim()).toBe('---');
  });

  test('an empty path is the file itself, with no range', () => {
    const at = locateSelection(fixtures[0].file, '');
    expect(at!.file).toBe(fixtures[0].file);
    expect(at!.startLine).toBe(undefined);
  });

  test('a path that no longer resolves falls back to the file', () => {
    const at = locateSelection(fixtures[0].file, '99.99');
    expect(at!.file).toBe(fixtures[0].file);
    expect(at!.startLine).toBe(undefined);
  });

  test('a file that does not exist has no location', () => {
    expect(locateSelection(path.join(CORPUS_DIR, 'nope.astro'), '0')).toBe(null);
  });
});
