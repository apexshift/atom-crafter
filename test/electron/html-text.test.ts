// @vitest-environment node
// Characters in the panel, spelling in the file.
// Ported from test/html-text.js

import fs from 'fs';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
import type { AstroNode, PageModel } from '../../electron/parse/astroParser.ts';
type HtmlTextModule = { decodeEntities: (raw: string) => string; encodeText: (chars: string) => string };
function requireHtmlText(): HtmlTextModule {
  const _m = require('../../electron/parse/htmlText.ts');
  if (typeof _m !== 'object') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as HtmlTextModule;
}
type AstroParserModule = { parsePage: (src: string) => { model: PageModel }; serializePage: (model: PageModel) => string };
function requireAstroParser(): AstroParserModule {
  const _m = require('../../electron/parse/astroParser.ts');
  if (typeof _m !== 'object') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as AstroParserModule;
}
const { decodeEntities, encodeText } = requireHtmlText();
const { parsePage, serializePage } = requireAstroParser();
const page = (body: string) => `---\nconst SITE_NAME = "Remarkable";\n---\n${body}\n`;

describe('html-text — characters in the panel, spelling in the file', () => {
  test('reading entities as characters', () => {
    const reads = (raw: string, want: string) =>
      expect(decodeEntities(raw) === want, [`${raw} reads as ${JSON.stringify(want)}`, JSON.stringify(decodeEntities(raw))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    reads('&copy;', '©');
    reads('&#160;', ' ');
    reads('&#xA9;', '©');
    reads('&amp;', '&');
    reads('a &lt; b &gt; c', 'a < b > c');
    reads('Let&rsquo;s go', 'Let’s go');
    reads('caf&eacute;', 'café');
    reads('&copy; 2026 &mdash; Remarkable', '© 2026 — Remarkable');
    reads('&unknowable;', '&unknowable;');
    reads('&#x110000;', '&#x110000;');
    reads('plain words', 'plain words');
    reads('a & b', 'a & b');
  });

  test('writing characters back as file-safe spelling', () => {
    const writes = (chars: string, want: string) =>
      expect(encodeText(chars) === want, [`${JSON.stringify(chars)} writes as ${want}`, JSON.stringify(encodeText(chars))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    writes('a & b', 'a &amp; b');
    writes('a < b', 'a &lt; b');
    writes('a > b', 'a &gt; b');
    writes('x y', 'x&#160;y');
    writes('© 2026', '© 2026');
    writes('Let’s go', 'Let’s go');
    expect(decodeEntities(encodeText('a & b < c')) === 'a & b < c', 'and what is written reads back as what it was').toBe(true);
  });

  test('through a page: decoded in the model, spelling kept in the file', () => {
    const FOOTER = page('<p class="footer_copyright">&copy;<span>2026</span>&#160;{SITE_NAME}</p>');
    const parsed = parsePage(FOOTER);
    const kids = parsed.model.nodes[0].children;
    if (!kids) throw new Error('children not set');
    expect(kids[0]?.value === '©', ['the copyright sign is a copyright sign', JSON.stringify(kids.map((k: AstroNode) => k.value))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(kids[2]?.value === ' ', ['and the hard space is a space', JSON.stringify(kids.map((k: AstroNode) => k.value))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(serializePage(parsePage(FOOTER).model) === FOOTER, 'an untouched page is written back exactly').toBe(true);
    for (const body of [
      '<p>&copy;&#160;{SITE_NAME}</p>',
      '<p>Let&rsquo;s create the remarkable</p>',
      '<p>\n  Let&rsquo;s create\n  the remarkable\n</p>',
      '<p>a &amp; b</p>',
      '<p>plain words</p>',
    ]) {
      expect(serializePage(parsePage(page(body)).model) === page(body), `and so is ${JSON.stringify(body.slice(0, 34))}`).toBe(true);
    }
  });

  test('an edit writes the characters and makes markup-safe entities', () => {
    const model = parsePage(page('<p>&copy; 2026</p>')).model;
    const children78 = model.nodes[0].children;
    if (!children78) throw new Error("children not set");
    const text = children78[0];
    if (!text) throw new Error("text node not found");
    text.value = '© 2026 Remarkable & Co';
    delete text.source;
    delete model.nodes[0].source;
    const out = serializePage(model);
    expect(/© 2026 Remarkable/.test(out), ['an edit writes the characters', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/&amp; Co/.test(out), ['with the ampersand made safe', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(parsePage(out).model.nodes[0].children?.[0]?.value === '© 2026 Remarkable & Co', ['and it reads back as what was typed', JSON.stringify(parsePage(out).model.nodes[0].children?.[0]?.value)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a wrapped run with an entity keeps its lines', () => {
    const wrapped = page('<p class="lead">\n  Let&rsquo;s create\n  the remarkable\n</p>');
    const out = serializePage(parsePage(wrapped).model);
    expect(out === wrapped, ['a wrapped run with an entity keeps its lines', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the real footer file, when present, shows characters not entities', () => {
    const REAL = '/Users/timothyricks/Documents/Projects/remarkable-agency/src/components/Footer.astro';
    if (!fs.existsSync(REAL)) return;
    const src = fs.readFileSync(REAL, 'utf8');
    const model = parsePage(src).model;
    const values: string[] = [];
    const walk = (list: AstroNode[]) => {
      for (const n of list) {
        if (n.kind === 'text' && n.value !== undefined) values.push(n.value);
        if (Array.isArray(n.children)) walk(n.children);
      }
    };
    walk(model.nodes);
    expect(!values.some((v) => /&[#a-z]/i.test(v)), ['the real footer shows characters, not entities', JSON.stringify(values.filter((v) => /&[#a-z]/i.test(v)))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(values.some((v) => v.trim() === '©'), ['and the copyright row is the sign itself', JSON.stringify(values)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(serializePage(parsePage(src).model) === src, 'while the file is left as it was').toBe(true);
  });
});
