// @vitest-environment node
// What a doc comment is allowed to promise a field.
// Ported from test/doc-defaults.js

import { createRequire } from 'module';

const require = createRequire(import.meta.url);

type SchemaRule = { prop: string; is: string; then: string; otherwise: string };
type SchemaBranch = { pins: Record<string, string[]>; defaults?: Record<string, string>; rules?: Record<string, SchemaRule> };
type SchemaUnion = { names: string[]; branches: SchemaBranch[] };
type SchemaField = { name: string; default?: unknown; hint?: unknown; doc?: string; options?: unknown[]; unions?: SchemaUnion[] };

function requireAstroParser() {
  const _m = require('../../electron/parse/astroParser.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    parsePropSchema: (src: string) => Map<string, SchemaField> | SchemaField[];
  };
}
const { parsePropSchema } = requireAstroParser();

const schemaFor = (doc: string) =>
  parsePropSchema(
    `---\ninterface Props {\n  /** ${doc} */\n  thing?: string;\n}\nconst { thing } = Astro.props;\n---\n<div>{thing}</div>\n`
  );

const field = (doc: string): Partial<SchemaField> => {
  const schema = schemaFor(doc);
  const list = Array.isArray(schema) ? schema : [...(schema?.values?.() ?? [])];
  return list.find((f) => f.name === 'thing') ?? {};
};

describe('doc-defaults — what a doc comment is allowed to promise a field', () => {
  test('a single value becomes the default', () => {
    const plain = field('Output format. Defaults to `webp`.');
    expect(plain.default === 'webp', ['a single value becomes the default', JSON.stringify(plain)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!plain.hint, ['a single value claims no hint', JSON.stringify(plain)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('two values claim no default, whatever joins them', () => {
    for (const [label, doc] of [
      ['for', 'Output format. Defaults to `webp`, or `svg` for SVG sources.'],
      ['when', 'What it says. Defaults to `Play`, or `Pause` when pressed.'],
      ['while', 'What it says. Defaults to `Play`, or `Pause` while pressed.'],
      ['going', 'Which way. Defaults to `Next`, or `Previous` going back.'],
      ['plain or', 'Which way. Defaults to `Next`, or `Previous`.'],
    ] satisfies [string, string][]) {
      const f = field(doc);
      expect(f.default === undefined, [`two values claim no default — ${label}`, JSON.stringify(f)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!!f.hint, [`two values leave a hint — ${label}`, JSON.stringify(f)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('unbackticked prose still reads as conditional', () => {
    const prose = field('Output format. Defaults to webp or svg for SVG sources.');
    expect(prose.default === undefined, ['unbackticked prose still reads as conditional', JSON.stringify(prose)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a decimal is one value', () => {
    const decimal = field('How far. Defaults to `1.5`.');
    expect(decimal.default === 1.5 || decimal.default === '1.5', ['a decimal is one value', JSON.stringify(decimal)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a union prop claims no default of its own; each branch has one', () => {
    const union = parsePropSchema(
      [
        '---',
        'type Props =',
        '  | {',
        '      variant: "play";',
        '      /** What it says. Defaults to `Play`. */',
        '      label?: string;',
        '    }',
        '  | {',
        '      variant: "close";',
        '      /** What it says. Defaults to `Close`. */',
        '      label?: string;',
        '    };',
        'const { variant, label } = Astro.props;',
        '---',
        '<button>{label}{variant}</button>',
      ].join('\n')
    );
    const unionList = Array.isArray(union) ? union : [...(union?.values?.() ?? [])];
    const labelField: Partial<SchemaField> = unionList.find((f) => f.name === 'label') ?? {};
    const table = (labelField.unions ?? []).find((u: SchemaUnion) => u.names.includes('label'));

    expect(labelField.default === undefined, ['the field claims no default of its own', JSON.stringify(labelField.default)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!table, ['the union is reported', JSON.stringify(labelField.unions)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const byVariant: Record<string, unknown> = {};
    if (!table) throw new Error('table not found');
    for (const b of table.branches) {
      const pinned = (b.pins.variant || [])[0];
      if (pinned) byVariant[pinned] = b.defaults?.label;
    }
    expect(byVariant.play === 'Play', ['play branch falls back to Play', JSON.stringify(byVariant)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(byVariant.close === 'Close', ['close branch falls back to Close', JSON.stringify(byVariant)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a named condition becomes a rule the panel can weigh', () => {
    const ruleFor = (doc: string) => {
      const src = [
        '---',
        'type Props =',
        '  | {',
        '      variant: "arrow";',
        `      /** ${doc} */`,
        '      label?: string;',
        '      direction?: "forward" | "back";',
        '    }',
        '  | { variant: "close"; label?: string; direction?: never };',
        'const { variant, label, direction } = Astro.props;',
        '---',
        '<button>{label}{variant}{direction}</button>',
      ].join('\n');
      const parsed = parsePropSchema(src);
      const list = Array.isArray(parsed) ? parsed : [...parsed.values()];
      const table = (list.find((f) => f.name === 'label')?.unions || []).find((u) => u.names.includes('label'));
      const arrow = (table?.branches || []).find((b) => (b.pins.variant || []).includes('arrow'));
      return arrow?.rules?.label;
    };

    const named = ruleFor('What it says. Defaults to `Next`, or `Previous` when direction is `back`.');
    if (!named) throw new Error('named rule not found');
    expect(!!named, ['a named condition becomes a rule', JSON.stringify(named)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(named.prop === 'direction', ['the rule reads its prop', JSON.stringify(named)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(named.is === 'back', ['the rule reads the value it turns on', JSON.stringify(named)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(named.then === 'Previous' && named.otherwise === 'Next', ['the rule reads both answers', JSON.stringify(named)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const bare = ruleFor('What it says. Defaults to `Play`, or `Pause` when pressed.');
    expect(bare && bare.prop === 'pressed' && bare.is === 'true', ['a bare boolean condition reads as true', JSON.stringify(bare)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const vague = ruleFor('What it says. Defaults to `Next`, or `Previous` for the other way.');
    expect(!vague, ['an unnamed condition stays a hint', JSON.stringify(vague)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the tip keeps what every branch says', () => {
    const shared = parsePropSchema(
      [
        '---',
        'type Props =',
        '  | {',
        '      variant: "play";',
        '      /** What it says. Defaults to `Play`. */',
        '      label?: string;',
        '    }',
        '  | {',
        '      variant: "close";',
        '      /** What it says. Defaults to `Close`. */',
        '      label?: string;',
        '    };',
        'const { variant, label } = Astro.props;',
        '---',
        '<button>{label}{variant}</button>',
      ].join('\n')
    );
    const sharedList = Array.isArray(shared) ? shared : [...shared.values()];
    const sharedLabel: Partial<SchemaField> = sharedList.find((f) => f.name === 'label') ?? {};
    expect(sharedLabel.doc === 'What it says.', ['the tip keeps what every branch says', JSON.stringify(sharedLabel.doc)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a prop declared once keeps its whole doc', () => {
    const single = parsePropSchema(
      [
        '---',
        'interface Props {',
        '  /** Output format. Defaults to `webp`. */',
        '  format?: string;',
        '}',
        'const { format } = Astro.props;',
        '---',
        '<img alt="" data-f={format} />',
      ].join('\n')
    );
    const singleList = Array.isArray(single) ? single : [...single.values()];
    const only: Partial<SchemaField> = singleList.find((f) => f.name === 'format') ?? {};
    expect(only.doc === 'Output format. Defaults to `webp`.', ['a prop declared once keeps its whole doc', JSON.stringify(only.doc)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a branch can pin a narrower option list than the prop as a whole', () => {
    const narrowed = parsePropSchema(
      [
        '---',
        'type Emphasis = "primary" | "secondary";',
        'type Props =',
        '  | { variant?: "main"; emphasis?: Emphasis | "link" }',
        '  | { variant: "close"; emphasis?: Emphasis };',
        'const { variant, emphasis } = Astro.props;',
        '---',
        '<button>{variant}{emphasis}</button>',
      ].join('\n')
    );
    const narrowedList = Array.isArray(narrowed) ? narrowed : [...narrowed.values()];
    const emphasis: Partial<SchemaField> = narrowedList.find((f) => f.name === 'emphasis') ?? {};
    const emTable = (emphasis.unions ?? []).find((u: SchemaUnion) => u.names.includes('emphasis'));
    const pinFor = (v: string) =>
      (emTable?.branches ?? []).find((b: SchemaBranch) => (b.pins.variant ?? []).includes(v))?.pins?.emphasis;

    expect((emphasis.options || []).length === 3, ['every value is still offered by the prop', JSON.stringify(emphasis.options)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!pinFor('close'), ['an alias behind a branch still pins it', JSON.stringify(pinFor('close'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(pinFor('close') && !pinFor('close')?.includes('link'), ['the narrow branch drops link', JSON.stringify(pinFor('close'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((pinFor('main') || []).includes('link'), ['the wide branch keeps link', JSON.stringify(pinFor('main'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
