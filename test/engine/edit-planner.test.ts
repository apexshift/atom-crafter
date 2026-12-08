// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { childrenOf, type ElementNode, type Node } from '../../shared/domain/pageNode.ts';
import { parsePage } from '../../engine/astro/parsePage.ts';
import { serializePage } from '../../engine/astro/print.ts';
import { plan } from '../../engine/edit/planner.ts';
import { applySplices } from '../../engine/edit/splice.ts';
import type { Intent } from '../../engine/edit/intent.ts';

const CORPUS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'corpus');
const expectations: Record<string, { identity?: string }> = JSON.parse(
  fs.readFileSync(path.join(CORPUS_DIR, '..', 'expectations.json'), 'utf8')
);
const corpus = fs
  .readdirSync(CORPUS_DIR)
  .filter((f) => f.endsWith('.astro'))
  .sort()
  .map((name) => ({ name, source: fs.readFileSync(path.join(CORPUS_DIR, name), 'utf8') }));

function findElement(nodes: Node[] | null | undefined, match: (n: ElementNode) => boolean): ElementNode | null {
  for (const n of nodes ?? []) {
    if (n.kind === 'element' && match(n)) return n;
    const nested = findElement(childrenOf(n), match);
    if (nested) return nested;
  }
  return null;
}

function editableModel(source: string) {
  const parsed = parsePage(source);
  if (!parsed.editable) throw new Error(parsed.reason);
  return parsed.model;
}

function splicesFor(source: string, intents: Intent[]) {
  const planned = plan(source, intents);
  if (!planned.ok) throw new Error(planned.error.message);
  return planned.value;
}

const probe = (nodeId: string): Intent => ({ kind: 'set-prop', nodeId, name: 'data-probe', value: { type: 'string', value: '1' } });

describe('a set-prop intent on a corpus page', () => {
  for (const { name, source } of corpus) {
    if (!parsePage(source).editable) continue;
    const target = findElement(editableModel(source).nodes, () => true);
    if (!target) continue;
    const edited = editableModel(source);
    const node = findElement(edited.nodes, (n) => n.id === target.id);
    if (node) node.props = { ...node.props, 'data-probe': { type: 'string', value: '1' } };
    const splices = splicesFor(source, [probe(target.id)]);
    const saved = applySplices(source, splices);

    test(`${name}: the saved file parses back to the edited page`, () => {
      expect(serializePage(editableModel(saved))).toBe(serializePage(edited));
    });

    test(`${name}: one splice, carrying the new attribute`, () => {
      expect(splices).toHaveLength(1);
      expect(splices[0]?.bytes).toContain('data-probe="1"');
    });

    if (expectations[name]?.identity === 'fail') continue;

    test(`${name}: splices applied to disk equal serialize of the edited page`, () => {
      expect(saved).toBe(serializePage(edited));
    });

    test(`${name}: only the edited line is spliced`, () => {
      expect(source.slice(splices[0]?.start, splices[0]?.end)).not.toContain('\n');
    });
  }
});

describe('full-page.astro', () => {
  const source = fs.readFileSync(path.join(CORPUS_DIR, 'full-page.astro'), 'utf8');
  const hero = findElement(editableModel(source).nodes, (n) => n.name === 'section');
  const heroId = hero?.id ?? '';

  test('changing one class inserts only the new bytes', () => {
    const at = source.indexOf('class="hero"') + 'class="hero'.length;

    expect(splicesFor(source, [{ kind: 'set-prop', nodeId: heroId, name: 'class', value: { type: 'string', value: 'hero wide' } }])).toEqual([
      { start: at, end: at, bytes: ' wide' },
    ]);
  });

  test('removing an attribute deletes only its bytes', () => {
    const at = source.indexOf(' class="hero"');

    expect(splicesFor(source, [{ kind: 'set-prop', nodeId: heroId, name: 'class', value: undefined }])).toEqual([
      { start: at, end: at + ' class="hero"'.length, bytes: '' },
    ]);
  });

  test('an edit below the round-trip drift lands at its disk offset', () => {
    const notice = findElement(editableModel(source).nodes, (n) => n.props?.['class']?.type === 'string' && n.props['class'].value === 'notice');
    const at = source.indexOf('class="notice"') + 'class="notice'.length;

    expect(splicesFor(source, [{ kind: 'set-prop', nodeId: notice?.id ?? '', name: 'class', value: { type: 'string', value: 'notice wide' } }])).toEqual([
      { start: at, end: at, bytes: ' wide' },
    ]);
  });

  test('an intent that changes nothing yields no splices, even on a page that does not round-trip', () => {
    expect(splicesFor(source, [{ kind: 'set-prop', nodeId: heroId, name: 'class', value: { type: 'string', value: 'hero' } }])).toEqual([]);
  });

  test('an unknown node is refused', () => {
    const planned = plan(source, [{ kind: 'set-prop', nodeId: 'n-missing', name: 'class', value: undefined }]);

    expect(planned.ok ? null : planned.error.code).toBe('node-not-found');
  });
});

test('a page the editor cannot represent is refused', () => {
  const planned = plan('<div>{a ? <b/> : <i/>}', []);

  expect(planned.ok).toBe(false);
});
