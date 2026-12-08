// @vitest-environment node
// Characters in the panel, spelling in the file.
// Ported from test/html-text.js

import fs from 'fs';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
import type { PageModel } from '../../shared/domain/pageModel.ts';
import { childrenOf, type Node } from '../../shared/domain/pageNode.ts';

const valueOf = (k: Node | undefined): string | undefined => (k && 'value' in k ? k.value : undefined);
import { parsePage } from '../../engine/astro/parsePage.ts';
import { serializePage } from '../../engine/astro/print.ts';

function pageModel(source: string) {
  const parsed = parsePage(source);
  if (!parsed.editable) throw new Error(parsed.reason);
  return parsed.model;
}

type HtmlTextModule = { decodeEntities: (raw: string) => string; encodeText: (chars: string) => string };
function requireHtmlText(): HtmlTextModule {
  const _m = require('../../engine/htmlText.ts');
  if (typeof _m !== 'object') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as HtmlTextModule;
}

const { decodeEntities, encodeText } = requireHtmlText();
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
    const parsed = pageModel(FOOTER);
    const kids = childrenOf(parsed.nodes[0]);
    if (!kids) throw new Error('children not set');
    expect(valueOf(kids[0]) === '©', ['the copyright sign is a copyright sign', JSON.stringify(kids.map(valueOf))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(valueOf(kids[2]) === ' ', ['and the hard space is a space', JSON.stringify(kids.map(valueOf))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(serializePage(pageModel(FOOTER)) === FOOTER, 'an untouched page is written back exactly').toBe(true);
    for (const body of [
      '<p>&copy;&#160;{SITE_NAME}</p>',
      '<p>Let&rsquo;s create the remarkable</p>',
      '<p>\n  Let&rsquo;s create\n  the remarkable\n</p>',
      '<p>a &amp; b</p>',
      '<p>plain words</p>',
    ]) {
      expect(serializePage(pageModel(page(body))) === page(body), `and so is ${JSON.stringify(body.slice(0, 34))}`).toBe(true);
    }
  });

  test('an edit writes the characters and makes markup-safe entities', () => {
    const model = pageModel(page('<p>&copy; 2026</p>'));
    const p = model.nodes[0];
    if (p?.kind !== 'element') throw new Error('p not found');
    const text = p.children?.[0];
    if (text?.kind !== 'text') throw new Error('text node not found');
    text.value = '© 2026 Remarkable & Co';
    delete text.source;
    delete p.source;
    const out = serializePage(model);
    expect(/© 2026 Remarkable/.test(out), ['an edit writes the characters', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/&amp; Co/.test(out), ['with the ampersand made safe', out].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(valueOf(childrenOf(pageModel(out).nodes[0])?.[0]) === '© 2026 Remarkable & Co', ['and it reads back as what was typed', JSON.stringify(valueOf(childrenOf(pageModel(out).nodes[0])?.[0]))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a wrapped run with an entity keeps its lines', () => {
    const wrapped = page('<p class="lead">\n  Let&rsquo;s create\n  the remarkable\n</p>');
    const out = serializePage(pageModel(wrapped));
    expect(out === wrapped, ['a wrapped run with an entity keeps its lines', JSON.stringify(out)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the real footer file, when present, shows characters not entities', () => {
    const REAL = '/Users/timothyricks/Documents/Projects/remarkable-agency/src/components/Footer.astro';
    if (!fs.existsSync(REAL)) return;
    const src = fs.readFileSync(REAL, 'utf8');
    const model = pageModel(src);
    const values: string[] = [];
    const walk = (list: Node[]) => {
      for (const n of list) {
        if (n.kind === 'text' && n.value !== undefined) values.push(n.value);
        const kids = childrenOf(n);
        if (Array.isArray(kids)) walk(kids);
      }
    };
    walk(model.nodes);
    expect(!values.some((v) => /&[#a-z]/i.test(v)), ['the real footer shows characters, not entities', JSON.stringify(values.filter((v) => /&[#a-z]/i.test(v)))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(values.some((v) => v.trim() === '©'), ['and the copyright row is the sign itself', JSON.stringify(values)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(serializePage(pageModel(src)) === src, 'while the file is left as it was').toBe(true);
  });
});
