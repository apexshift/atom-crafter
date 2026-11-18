// @vitest-environment node
// Compile gate for the marked source the dev server serves.
// Ported from test/markers.js — CLI extra-project walk is not part of the Vitest gate.

import { createRequire } from 'module';

const require = createRequire(import.meta.url);
import type { PageModel } from '../../electron/parse/astroParser.ts';
type AstroParserModule = {
  parsePage: (src: string) => { editable: boolean; model: PageModel };
  serializePageMarked: (model: PageModel) => string;
};
function requireAstroParser(): AstroParserModule {
  const _m = require('../../electron/parse/astroParser.ts');
  if (typeof _m !== 'object') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as AstroParserModule;
}
const { parsePage, serializePageMarked } = requireAstroParser();
function indented(text: string) {
  return text
    .trimEnd()
    .split('\n')
    .map((l) => '      ' + l)
    .join('\n');
}

function markersIn(text: string) {
  return new Set([...text.matchAll(/atom-[se]:([\w|./-]+?)-->/g)].map((m) => m[0]));
}

const CASES: Record<string, string> = {
  'loop, arrow body': '---\nconst xs = [1];\n---\n<ul>{xs.map((x) => (<li>{x}</li>))}</ul>\n',
  'loop, no parens': '---\nconst xs = [1];\n---\n<ul>{xs.map((x) => <li>{x}</li>)}</ul>\n',
  'loop, block body': '---\nconst xs = [1];\n---\n<ul>{xs.map((x) => { const y = x * 2; return (<li>{y}</li>); })}</ul>\n',
  'loop, two children': '---\nconst xs = [1];\n---\n<ul>{xs.map((x) => (<li>{x}</li>))}</ul>\n',
  'loop of components': '---\nimport Card from "../components/Card.astro";\nconst xs = [1];\n---\n<div>{xs.map((x) => (<Card title={x} />))}</div>\n',
  'nested loops': '---\nconst rows = [[1]];\n---\n<div>{rows.map((row) => (<ul>{row.map((c) => (<li>{c}</li>))}</ul>))}</div>\n',
  'conditional, &&': '---\nconst c = true;\n---\n<div>{c && <p>x</p>}</div>\n',
  'conditional, ternary': '---\nconst c = true;\n---\n<div>{c ? <p>a</p> : <p>b</p>}</div>\n',
  'loop inside conditional': '---\nconst c = true;\nconst xs = [1];\n---\n<div>{c && <ul>{xs.map((x) => (<li>{x}</li>))}</ul>}</div>\n',
  'slotted child': '---\nimport Card from "../components/Card.astro";\n---\n<Card><h2 slot="header">Hi</h2><p>Body</p></Card>\n',
  'plain elements': '---\n---\n<div><p>hi</p></div>\n',
  'inline run': '---\n---\n<nav>\n  <a href="/docs">Docs</a>\n  <span>/</span>\n  <span>Here</span>\n</nav>\n',
};

type Diagnostic = { severity?: string | number; text?: string };
type Compiler = { label: string; transform: (src: string, opts: { filename: string }) => Promise<{ code: string; diagnostics?: Diagnostic[] }> };

describe('markers — compile gate for the marked source the dev server serves', () => {
  let compilers: Compiler[];

  beforeAll(async () => {
    const wanted: [string, string][] = [
      ['@astrojs/compiler-rs', 'Astro 7+'],
      ['@astrojs/compiler', 'Astro <=6'],
    ];
    const found: Compiler[] = [];
    for (const [pkg, label] of wanted) {
      try {
        found.push({ label: `${pkg} (${label})`, transform: (await import(pkg)).transform });
      } catch {
        // Not installed — reported below rather than skipped quietly.
      }
    }
    compilers = found;
    expect(compilers.length > 0, ['an Astro compiler is installed', 'no Astro compiler installed — this gate cannot run.\n  npm i -D @astrojs/compiler-rs @astrojs/compiler'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('inline run tags land on the words and keep the spaces', () => {
    const source = '---\n---\n<nav>\n  <a href="/docs">Docs</a>\n  <span>/</span>\n  <span>Here</span>\n</nav>\n';
    const parsed = parsePage(source);
    expect(parsed.editable, ['inline run tags', '    page did not parse'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const marked = serializePageMarked(parsed.model);
    for (const path of ['0.0', '0.2', '0.4']) {
      expect(marked.includes(`data-atom-p="${path}"`), [`inline run tags for ${path}`, indented(marked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(/>Docs<\/a> <span[^>]*>\/<\/span> <span/.test(marked), ['the run keeps its spacing', indented(marked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test.each(Object.entries(CASES))('%s compiles and keeps its markers', async (label, source) => {
    const parsed = parsePage(source);
    if (!parsed.editable) return;
    const marked = serializePageMarked(parsed.model);
    const expected = markersIn(marked);
    for (const compiler of compilers) {
      const result = await compiler.transform(marked, { filename: '/page.astro' });
      const errors = (result.diagnostics || []).filter(
        (d: Diagnostic) => d.severity === 'error' || d.severity === 1
      );
      expect(errors.length === 0, [`${label} compiles under ${compiler.label}`, errors[0]?.text + '\n' + indented(marked)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const lost = [...expected].filter((m) => !result.code.includes(m));
      expect(lost.length === 0, [`${label} keeps markers under ${compiler.label}`, `${lost.length} marker${lost.length === 1 ? '' : 's'} dropped\n      ${lost.join(' ')}\n${indented(marked)}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });
});
