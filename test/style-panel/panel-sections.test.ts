// Every declaration shows up somewhere in the panel.
// Ported from test/panel-sections.js — uses Vitest jsdom (unused) + direct imports.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { sectionOf, groupDeclarations, groupProps, type SectionGroup, type SectionPropGroup } from '../../electron-renderer/features/style-panel/lib/sections.js';
import type { ParsedDeclaration } from '../../electron-renderer/features/style-panel/lib/types.ts';
// Minimal helper — fill in required fields groupDeclarations does not read.
function toTestDecl(prop: string, value: string): ParsedDeclaration {
  return { prop, value, declId: '', important: false, node: null! };
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
describe('panel-sections — every declaration shows up somewhere in the panel', () => {
  test('inset is drawn under Custom properties', () => {
    const decls = [
      toTestDecl('position', 'absolute'),
      toTestDecl('inset', '0'),
      toTestDecl('content', '""'),
    ];
    const groups = Object.fromEntries(
      groupDeclarations(decls).map((g: SectionGroup) => [g.def.label, g.decls.map((d) => d.prop)])
    );
    expect(Object.values(groups).flat().includes('inset'), ['inset is drawn', JSON.stringify(groups)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((groups['Custom properties'] || []).join(',') === 'inset,content', ['under Custom properties, with the rest the panel has no control for', JSON.stringify(groups)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((groups.Position || []).join(',') === 'position', ['and Position still has what it does draw', JSON.stringify(groups)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(groupProps(['inset', 'top']).some((g: SectionPropGroup) => g.def.id === 'other' && g.props.includes('inset')), ['the same holds for the resolved model', JSON.stringify(groupProps(['inset', 'top']).map((g: SectionPropGroup) => [g.def.id, g.props]))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('shorthands with no control go to Custom properties', () => {
    for (const [prop, longhand] of ([
      ['inset', 'top'],
      ['outline', 'outline-color'],
      ['border-top', 'border-top-style'],
      ['border-left', 'border-left-style'],
      ['columns', 'column-count'],
      ['column-rule', 'column-rule-width'],
    ] satisfies [string, string][])) {
      expect(sectionOf(prop) === 'other', [`${prop} goes to Custom properties`, sectionOf(prop)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(sectionOf(longhand) !== 'other', [`while ${longhand} keeps its section`, sectionOf(longhand)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(sectionOf('--brand') === 'other', 'an unknown property still goes there too').toBe(true);
    expect(sectionOf('box-shadow') === 'effects', ['and a property with a control does not', sectionOf('box-shadow')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('every ordered property is drawn by the section that claims it', () => {
    const panelDir = path.join(__dirname, '..', '..', 'electron-renderer', 'features', 'style-panel');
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
    expect(ordered.length > 40, ['the sections name properties to sort', `${ordered.length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const swallowed = ordered.filter(
      (prop) => sectionOf(prop) !== 'other' && !text.includes(`'${prop}'`) && !text.includes(`"${prop}"`)
    );
    expect(swallowed.length === 0, ['and every one of them is drawn by the section that claims it', `nothing renders: ${swallowed.join(', ')} — give it a control, or list it in NO_CONTROL`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
