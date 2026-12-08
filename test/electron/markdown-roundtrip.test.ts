// @vitest-environment node

import { parseMarkdownPage, serializeMarkdownPage } from '../../engine/markdown/parse.ts';
import { childrenOf, nameOf, type Node } from '../../shared/domain/pageNode.ts';

function idsOf(nodes: readonly Node[]): string[] {
  const out: string[] = [];
  for (const node of nodes) {
    out.push(node.id);
    const kids = childrenOf(node);
    if (kids) out.push(...idsOf(kids));
  }
  return out;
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

  test('parsing one page twice returns the same node ids', () => {
    const first = idsOf(parseMarkdownPage(POST).model.nodes);
    const second = idsOf(parseMarkdownPage(POST).model.nodes);
    expect(first.length).toBeGreaterThan(0);
    expect(second).toEqual(first);
    expect(new Set(first).size).toBe(first.length);
  });

  test('a heading id follows its position in the page', () => {
    const headings = (source: string) =>
      parseMarkdownPage(source).model.nodes.filter((node) => nameOf(node) === 'h1').map((node) => node.id);
    const plain = headings('# A\n\n# B\n');
    const again = headings('# A\n\n# B\n');
    const shifted = headings('# A\n\n\n# B\n');
    expect(again).toEqual(plain);
    expect(plain).toHaveLength(2);
    expect(shifted[0]).toBe(plain[0]);
    expect(shifted[1]).not.toBe(plain[1]);
  });
});
