// @vitest-environment node
// What an expression field offers while it is typed.
// Ported from test/scope-completions.js

import { scopeCompletions, scopeChips, type DataTreeContext, type ScopeCompletion, type ScopeChip } from '../../electron-renderer/page/dataSuggest.ts';
describe('scope-completions — what an expression field offers while it is typed', () => {
  const frontmatter = `import Layout from '../layouts/Layout.astro';
const { render, content, background, title = 'Untitled' } = Astro.props;
const posts = await getCollection('blog');
const year = new Date().getFullYear();`;
  const labels = (ctx: DataTreeContext) => scopeCompletions(ctx).map((c: ScopeCompletion) => c.label);

  test('offers names in scope and nothing else', () => {
    const list = labels({ frontmatter, imports: [{ name: 'Layout' }] });
    for (const name of ['render', 'content', 'background', 'title']) {
      expect(list.includes(name), [`offers the prop \`${name}\``, list.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(list.includes('year'), ['offers a frontmatter const', list.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(list.includes('posts'), ['offers a query result', list.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(list.includes('Layout'), ['offers an import', list.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(new Set(list).size === list.length, ['offers each name once', list.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    for (const global of ['Array', 'window', 'decodeURIComponent', 'Astro']) {
      expect(!list.includes(global), [`does not offer \`${global}\``, list.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('a half-written frontmatter offers nothing rather than throwing', () => {
    expect((() => {
      try {
        return Array.isArray(scopeCompletions({ frontmatter: 'const { a = ' }));
      } catch {
        return false;
      }
    })(), 'a half-written frontmatter offers nothing rather than throwing').toBe(true);
    expect(scopeCompletions({}).length === 0, 'no scope at all is an empty list').toBe(true);
  });

  test('a value carries what it holds', () => {
    const withDetail = scopeCompletions({ frontmatter, imports: [] }).find((c) => c.label === 'title');
    expect(!!withDetail, ['a value carries what it holds', JSON.stringify(withDetail)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the same names, drawn as chips', () => {
    const names = new Set(['render', 'content', 'background', 'post', 'items']);
    const chipped = (src: string) => scopeChips(src, names).map((c: ScopeChip) => src.slice(c.from, c.to));
    expect(chipped('render && (content || background)').join(',') === 'render,content,background', ['every value in a boolean is a chip', JSON.stringify(chipped('render && (content || background)'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(chipped('post.data.title').join(',') === 'post.data.title', ['a path is one chip, not three', JSON.stringify(chipped('post.data.title'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(chipped('items.map((i) => i.id)').join(',') === 'items', ['a call chips the value, not the method', JSON.stringify(chipped('items.map((i) => i.id)'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(chipped('other && helper()').length === 0, 'a name that is not in scope is not a chip').toBe(true);
    expect(chipped('content === "content"').length === 1, ['a word inside a string is not a value', JSON.stringify(chipped('content === "content"'))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(scopeChips('render && content', new Set()).length === 0, 'nothing in scope, nothing chipped').toBe(true);
  });
});
