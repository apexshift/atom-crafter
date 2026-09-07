// @vitest-environment node
// Compile gate for the marked source the dev server serves.
// Ported from test/markers.js — CLI extra-project walk is not part of the Vitest gate.

import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { parsePage, serializePageMarked } = require('../electron/astroParser.js') as {
  parsePage: (src: string) => { editable: boolean; model: any };
  serializePageMarked: (model: any) => string;
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? `\n${detail}` : ''}`).toBe(true);

function indented(text: string) {
  return text
    .trimEnd()
    .split('\n')
    .map((l) => '      ' + l)
    .join('\n');
}

function markersIn(text: string) {
  return new Set([...text.matchAll(/avb-[se]:([\w|./-]+?)-->/g)].map((m) => m[0]));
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

type Compiler = { label: string; transform: (src: string, opts: { filename: string }) => Promise<{ code: string; diagnostics?: any[] }> };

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
    check(
      'an Astro compiler is installed',
      compilers.length > 0,
      'no Astro compiler installed — this gate cannot run.\n  npm i -D @astrojs/compiler-rs @astrojs/compiler'
    );
  });

  test('inline run tags land on the words and keep the spaces', () => {
    const source = '---\n---\n<nav>\n  <a href="/docs">Docs</a>\n  <span>/</span>\n  <span>Here</span>\n</nav>\n';
    const parsed = parsePage(source);
    check('inline run tags', parsed.editable, '    page did not parse');
    const marked = serializePageMarked(parsed.model);
    for (const path of ['0.0', '0.2', '0.4']) {
      check(`inline run tags for ${path}`, marked.includes(`data-avb-p="${path}"`), indented(marked));
    }
    check('the run keeps its spacing', />Docs<\/a> <span[^>]*>\/<\/span> <span/.test(marked), indented(marked));
  });

  test.each(Object.entries(CASES))('%s compiles and keeps its markers', async (label, source) => {
    const parsed = parsePage(source);
    if (!parsed.editable) return;
    const marked = serializePageMarked(parsed.model);
    const expected = markersIn(marked);
    for (const compiler of compilers) {
      const result = await compiler.transform(marked, { filename: '/page.astro' });
      const errors = (result.diagnostics || []).filter(
        (d: any) => d.severity === 'error' || d.severity === 1
      );
      check(`${label} compiles under ${compiler.label}`, errors.length === 0, errors[0]?.text + '\n' + indented(marked));
      const lost = [...expected].filter((m) => !result.code.includes(m));
      check(
        `${label} keeps markers under ${compiler.label}`,
        lost.length === 0,
        `${lost.length} marker${lost.length === 1 ? '' : 's'} dropped\n      ${lost.join(' ')}\n${indented(marked)}`
      );
    }
  });
});
