// @vitest-environment node
// Characters in the panel, spelling in the file.
// Ported from test/html-text.js

import fs from 'fs';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { decodeEntities, encodeText } = require('../electron/htmlText.js') as {
  decodeEntities: (raw: string) => string;
  encodeText: (chars: string) => string;
};
const { parsePage, serializePage } = require('../electron/astroParser.js') as {
  parsePage: (src: string) => { model: any };
  serializePage: (model: any) => string;
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

const page = (body: string) => `---\nconst SITE_NAME = "Remarkable";\n---\n${body}\n`;

describe('html-text — characters in the panel, spelling in the file', () => {
  test('reading entities as characters', () => {
    const reads = (raw: string, want: string) =>
      check(`${raw} reads as ${JSON.stringify(want)}`, decodeEntities(raw) === want, JSON.stringify(decodeEntities(raw)));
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
      check(`${JSON.stringify(chars)} writes as ${want}`, encodeText(chars) === want, JSON.stringify(encodeText(chars)));
    writes('a & b', 'a &amp; b');
    writes('a < b', 'a &lt; b');
    writes('a > b', 'a &gt; b');
    writes('x y', 'x&#160;y');
    writes('© 2026', '© 2026');
    writes('Let’s go', 'Let’s go');
    check('and what is written reads back as what it was', decodeEntities(encodeText('a & b < c')) === 'a & b < c');
  });

  test('through a page: decoded in the model, spelling kept in the file', () => {
    const FOOTER = page('<p class="footer_copyright">&copy;<span>2026</span>&#160;{SITE_NAME}</p>');
    const parsed = parsePage(FOOTER);
    const kids = parsed.model.nodes[0].children;
    check(
      'the copyright sign is a copyright sign',
      kids[0]?.value === '©',
      JSON.stringify(kids.map((k: any) => k.value))
    );
    check(
      'and the hard space is a space',
      kids[2]?.value === ' ',
      JSON.stringify(kids.map((k: any) => k.value))
    );
    check('an untouched page is written back exactly', serializePage(parsePage(FOOTER).model) === FOOTER);
    for (const body of [
      '<p>&copy;&#160;{SITE_NAME}</p>',
      '<p>Let&rsquo;s create the remarkable</p>',
      '<p>\n  Let&rsquo;s create\n  the remarkable\n</p>',
      '<p>a &amp; b</p>',
      '<p>plain words</p>',
    ]) {
      check(`and so is ${JSON.stringify(body.slice(0, 34))}`, serializePage(parsePage(page(body)).model) === page(body));
    }
  });

  test('an edit writes the characters and makes markup-safe entities', () => {
    const model = parsePage(page('<p>&copy; 2026</p>')).model;
    const text = model.nodes[0].children[0];
    text.value = '© 2026 Remarkable & Co';
    delete text.source;
    delete model.nodes[0].source;
    const out = serializePage(model);
    check('an edit writes the characters', /© 2026 Remarkable/.test(out), out);
    check('with the ampersand made safe', /&amp; Co/.test(out), out);
    check(
      'and it reads back as what was typed',
      parsePage(out).model.nodes[0].children[0].value === '© 2026 Remarkable & Co',
      JSON.stringify(parsePage(out).model.nodes[0].children[0].value)
    );
  });

  test('a wrapped run with an entity keeps its lines', () => {
    const wrapped = page('<p class="lead">\n  Let&rsquo;s create\n  the remarkable\n</p>');
    const out = serializePage(parsePage(wrapped).model);
    check('a wrapped run with an entity keeps its lines', out === wrapped, JSON.stringify(out));
  });

  test('the real footer file, when present, shows characters not entities', () => {
    const REAL = '/Users/timothyricks/Documents/Projects/remarkable-agency/src/components/Footer.astro';
    if (!fs.existsSync(REAL)) return;
    const src = fs.readFileSync(REAL, 'utf8');
    const model = parsePage(src).model;
    const values: string[] = [];
    const walk = (list: any[]) => {
      for (const n of list) {
        if (n.kind === 'text') values.push(n.value);
        if (Array.isArray(n.children)) walk(n.children);
      }
    };
    walk(model.nodes);
    check('the real footer shows characters, not entities', !values.some((v) => /&[#a-z]/i.test(v)), JSON.stringify(values.filter((v) => /&[#a-z]/i.test(v))));
    check(
      'and the copyright row is the sign itself',
      values.some((v) => v.trim() === '©'),
      JSON.stringify(values)
    );
    check('while the file is left as it was', serializePage(parsePage(src).model) === src);
  });
});
