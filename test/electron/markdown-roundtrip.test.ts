// @vitest-environment node

import { parseMarkdownPage, serializeMarkdownPage } from '../../electron/parse/markdownParser.ts';
import type { AstroNode } from '../../electron/parse/astroParser.ts';

function idsOf(nodes: readonly AstroNode[]): string[] {
  const out: string[] = [];
  for (const node of nodes) {
    out.push(node.id);
    if (node.children) out.push(...idsOf(node.children));
  }
  return out;
}

function idNum(id: string): number {
  return Number(id.slice(1));
}

const POST = [
  '---',
  'title: Notes',
  'layout: "../layouts/Post.astro"',
  '---',
  '',
  '# A title',
  '',
  'A paragraph with **bold** and a [link](https://example.com).',
  '',
  '## Closed ##',
  '',
  'Setext one',
  '==========',
  '',
  '- alpha',
  '- beta',
  '',
  '1. first',
  '1. second',
  '',
  '> a quote',
  '> second line',
  '',
  '```js',
  'const n = 1;',
  '```',
  '',
  '---',
  '',
  '![alt](./img.png "title")',
  '',
  '| a | b |',
  '| - | - |',
  '| 1 | 2 |',
  '',
  '<div class="note">',
  '  <span>kept</span>',
  '</div>',
  '',
  '',
].join('\n');

const MDX = [
  '---',
  'layout: "../layouts/Post.astro"',
  '---',
  '',
  'import Card from "../components/Card.astro"',
  '',
  '# Hello',
  '',
  '<Card title="Hi" />',
  '',
  'A paragraph.',
  '',
].join('\n');

const DECODER_MD = '# Hi\n\nSome *text* <b>x</b>\n\n- a\n- b\n\n```js\nx\n```\n\n---\n\n![i](a.png)\n';
const DECODER_MDX = 'import X from "y"\n\n# Hi\n\n<X client:load />\n';

describe('markdown page round trip', () => {
  test('an untouched markdown page serializes to the same bytes', () => {
    const model = parseMarkdownPage(POST).model;
    expect(model.format).toBe('md');
    expect(model.layoutPath).toBe('../layouts/Post.astro');
    expect(model.frontmatterLang).toBe('yaml');
    expect(serializeMarkdownPage(model)).toBe(POST);
    expect(serializeMarkdownPage(parseMarkdownPage(serializeMarkdownPage(model)).model)).toBe(POST);
  });

  test('an untouched mdx page serializes to the same bytes', () => {
    const model = parseMarkdownPage(MDX, { mdx: true }).model;
    expect(model.format).toBe('mdx');
    expect(model.layoutPath).toBe('../layouts/Post.astro');
    expect(serializeMarkdownPage(model)).toBe(MDX);
  });

  test.each([
    ['decoder markdown', DECODER_MD, false],
    ['decoder mdx', DECODER_MDX, true],
    ['no trailing newline', '# Hi', false],
    ['newline only', '\n', false],
    ['crlf', '# Hi\r\n\r\nParagraph\r\n', false],
  ] as const)('%s round-trips', (_name, source, mdx) => {
    expect(serializeMarkdownPage(parseMarkdownPage(source, { mdx }).model)).toBe(source);
  });

  test('an empty page serializes as a single newline', () => {
    expect(serializeMarkdownPage(parseMarkdownPage('').model)).toBe('\n');
  });

  test('node ids keep counting across parses of the same page', () => {
    const first = parseMarkdownPage('# Hi\n').model.nodes;
    const second = parseMarkdownPage('# Hi\n').model.nodes;
    const heading = first[0];
    const again = second[0];
    if (!heading || !again) throw new Error('expected a heading');
    const text = heading.children?.[0];
    const textAgain = again.children?.[0];
    if (!text || !textAgain) throw new Error('expected heading text');
    expect(heading.name).toBe('h1');
    expect(text.kind).toBe('text');
    expect(text.value).toBe('Hi');
    expect(idNum(text.id)).toBe(idNum(heading.id) - 1);
    expect(idNum(again.id)).toBe(idNum(heading.id) + 2);
    expect(idNum(textAgain.id)).toBe(idNum(text.id) + 2);
    const seen = idsOf(first);
    expect(new Set(seen).size).toBe(seen.length);
    expect(idsOf(second).some((id) => seen.includes(id))).toBe(false);
  });
});
