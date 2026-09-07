// @vitest-environment node
// What a doc comment is allowed to promise a field.
// Ported from test/doc-defaults.js

import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { parsePropSchema } = require('../electron/astroParser.js') as {
  parsePropSchema: (src: string) => Map<string, any> | any[];
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const schemaFor = (doc: string) =>
  parsePropSchema(
    `---\ninterface Props {\n  /** ${doc} */\n  thing?: string;\n}\nconst { thing } = Astro.props;\n---\n<div>{thing}</div>\n`
  );

const field = (doc: string) => {
  const schema = schemaFor(doc);
  const list = Array.isArray(schema) ? schema : [...(schema?.values?.() ?? [])];
  return list.find((f: any) => f.name === 'thing') || {};
};

describe('doc-defaults — what a doc comment is allowed to promise a field', () => {
  test('a single value becomes the default', () => {
    const plain = field('Output format. Defaults to `webp`.');
    check('a single value becomes the default', plain.default === 'webp', JSON.stringify(plain));
    check('a single value claims no hint', !plain.hint, JSON.stringify(plain));
  });

  test('two values claim no default, whatever joins them', () => {
    for (const [label, doc] of [
      ['for', 'Output format. Defaults to `webp`, or `svg` for SVG sources.'],
      ['when', 'What it says. Defaults to `Play`, or `Pause` when pressed.'],
      ['while', 'What it says. Defaults to `Play`, or `Pause` while pressed.'],
      ['going', 'Which way. Defaults to `Next`, or `Previous` going back.'],
      ['plain or', 'Which way. Defaults to `Next`, or `Previous`.'],
    ] as [string, string][]) {
      const f = field(doc);
      check(`two values claim no default — ${label}`, f.default === undefined, JSON.stringify(f));
      check(`two values leave a hint — ${label}`, !!f.hint, JSON.stringify(f));
    }
  });

  test('unbackticked prose still reads as conditional', () => {
    const prose = field('Output format. Defaults to webp or svg for SVG sources.');
    check('unbackticked prose still reads as conditional', prose.default === undefined, JSON.stringify(prose));
  });

  test('a decimal is one value', () => {
    const decimal = field('How far. Defaults to `1.5`.');
    check('a decimal is one value', decimal.default === 1.5 || decimal.default === '1.5', JSON.stringify(decimal));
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
    const labelField = unionList.find((f: any) => f.name === 'label') || {};
    const table = (labelField.unions || []).find((u: any) => u.names.includes('label'));

    check('the field claims no default of its own', labelField.default === undefined, JSON.stringify(labelField.default));
    check('the union is reported', !!table, JSON.stringify(labelField.unions));
    const byVariant: Record<string, unknown> = {};
    for (const b of table.branches) {
      const pinned = (b.pins.variant || [])[0];
      if (pinned) byVariant[pinned] = b.defaults?.label;
    }
    check('play branch falls back to Play', byVariant.play === 'Play', JSON.stringify(byVariant));
    check('close branch falls back to Close', byVariant.close === 'Close', JSON.stringify(byVariant));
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
      const table = (list.find((f: any) => f.name === 'label')?.unions || []).find((u: any) => u.names.includes('label'));
      const arrow = (table?.branches || []).find((b: any) => (b.pins.variant || []).includes('arrow'));
      return arrow?.rules?.label;
    };

    const named = ruleFor('What it says. Defaults to `Next`, or `Previous` when direction is `back`.');
    check('a named condition becomes a rule', !!named, JSON.stringify(named));
    check('the rule reads its prop', named.prop === 'direction', JSON.stringify(named));
    check('the rule reads the value it turns on', named.is === 'back', JSON.stringify(named));
    check('the rule reads both answers', named.then === 'Previous' && named.otherwise === 'Next', JSON.stringify(named));

    const bare = ruleFor('What it says. Defaults to `Play`, or `Pause` when pressed.');
    check('a bare boolean condition reads as true', bare && bare.prop === 'pressed' && bare.is === 'true', JSON.stringify(bare));

    const vague = ruleFor('What it says. Defaults to `Next`, or `Previous` for the other way.');
    check('an unnamed condition stays a hint', !vague, JSON.stringify(vague));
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
    const sharedLabel = [...(shared as Map<string, any>).values()].find((f: any) => f.name === 'label') || {};
    check(
      'the tip keeps what every branch says',
      sharedLabel.doc === 'What it says.',
      JSON.stringify(sharedLabel.doc)
    );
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
    const only = [...(single as Map<string, any>).values()].find((f: any) => f.name === 'format') || {};
    check(
      'a prop declared once keeps its whole doc',
      only.doc === 'Output format. Defaults to `webp`.',
      JSON.stringify(only.doc)
    );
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
    const emphasis = [...(narrowed as Map<string, any>).values()].find((f: any) => f.name === 'emphasis') || {};
    const emTable = (emphasis.unions || []).find((u: any) => u.names.includes('emphasis'));
    const pinFor = (v: string) =>
      (emTable?.branches || []).find((b: any) => (b.pins.variant || []).includes(v))?.pins?.emphasis;

    check('every value is still offered by the prop', (emphasis.options || []).length === 3, JSON.stringify(emphasis.options));
    check('an alias behind a branch still pins it', !!pinFor('close'), JSON.stringify(pinFor('close')));
    check('the narrow branch drops link', pinFor('close') && !pinFor('close').includes('link'), JSON.stringify(pinFor('close')));
    check('the wide branch keeps link', (pinFor('main') || []).includes('link'), JSON.stringify(pinFor('main')));
  });
});
