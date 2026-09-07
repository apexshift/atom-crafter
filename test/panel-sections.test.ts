// Every declaration shows up somewhere in the panel.
// Ported from test/panel-sections.js — uses Vitest jsdom (unused) + direct imports.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { sectionOf, groupDeclarations, groupProps } from '../src/style-panel/lib/sections.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('panel-sections — every declaration shows up somewhere in the panel', () => {
  test('inset is drawn under Custom properties', () => {
    const decls = [
      { prop: 'position', value: 'absolute' },
      { prop: 'inset', value: '0' },
      { prop: 'content', value: '""' },
    ];
    const groups = Object.fromEntries(
      groupDeclarations(decls).map((g: any) => [g.def.label, g.decls.map((d: any) => d.prop)])
    );
    check('inset is drawn', Object.values(groups).flat().includes('inset'), JSON.stringify(groups));
    check(
      'under Custom properties, with the rest the panel has no control for',
      (groups['Custom properties'] || []).join(',') === 'inset,content',
      JSON.stringify(groups)
    );
    check('and Position still has what it does draw', (groups.Position || []).join(',') === 'position', JSON.stringify(groups));
    check('the same holds for the resolved model',
      groupProps(['inset', 'top']).some((g: any) => g.def.id === 'other' && g.props.includes('inset')),
      JSON.stringify(groupProps(['inset', 'top']).map((g: any) => [g.def.id, g.props]))
    );
  });

  test('shorthands with no control go to Custom properties', () => {
    for (const [prop, longhand] of [
      ['inset', 'top'],
      ['outline', 'outline-color'],
      ['border-top', 'border-top-width'],
      ['border-left', 'border-left-style'],
      ['columns', 'column-count'],
      ['column-rule', 'column-rule-width'],
    ] as [string, string][]) {
      check(`${prop} goes to Custom properties`, sectionOf(prop) === 'other', sectionOf(prop));
      check(`while ${longhand} keeps its section`, sectionOf(longhand) !== 'other', sectionOf(longhand));
    }
    check('an unknown property still goes there too', sectionOf('--brand') === 'other');
    check('and a property with a control does not', sectionOf('box-shadow') === 'effects', sectionOf('box-shadow'));
  });

  test('every ordered property is drawn by the section that claims it', () => {
    const panelDir = path.join(__dirname, '..', 'src', 'style-panel');
    const sources: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (/\.(tsx|ts)$/.test(entry.name) && !file.endsWith(path.join('lib', 'sections.ts'))) {
          sources.push(fs.readFileSync(file, 'utf8'));
        }
      }
    };
    walk(panelDir);
    const text = sources.join('\n');
    const sectionsSrc = fs.readFileSync(path.join(panelDir, 'lib', 'sections.ts'), 'utf8');
    const ordered = [
      ...new Set(
        [...sectionsSrc.matchAll(/order: \[([\s\S]*?)\]/g)]
          .flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]))
      ),
    ];
    check('the sections name properties to sort', ordered.length > 40, `${ordered.length}`);
    const swallowed = ordered.filter(
      (prop) => sectionOf(prop) !== 'other' && !text.includes(`'${prop}'`) && !text.includes(`"${prop}"`)
    );
    check(
      'and every one of them is drawn by the section that claims it',
      swallowed.length === 0,
      `nothing renders: ${swallowed.join(', ')} — give it a control, or list it in NO_CONTROL`
    );
  });
});
