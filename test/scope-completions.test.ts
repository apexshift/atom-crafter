// What an expression field offers while it is typed.
// Ported from test/scope-completions.js

import { scopeCompletions, scopeChips } from '../src/dataSuggest.js';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('scope-completions — what an expression field offers while it is typed', () => {
  const frontmatter = `import Layout from '../layouts/Layout.astro';
const { render, content, background, title = 'Untitled' } = Astro.props;
const posts = await getCollection('blog');
const year = new Date().getFullYear();`;
  const labels = (ctx: any) => scopeCompletions(ctx).map((c: any) => c.label);

  test('offers names in scope and nothing else', () => {
    const list = labels({ frontmatter, imports: [{ name: 'Layout' }] });
    for (const name of ['render', 'content', 'background', 'title']) {
      check(`offers the prop \`${name}\``, list.includes(name), list.join(', '));
    }
    check('offers a frontmatter const', list.includes('year'), list.join(', '));
    check('offers a query result', list.includes('posts'), list.join(', '));
    check('offers an import', list.includes('Layout'), list.join(', '));
    check('offers each name once', new Set(list).size === list.length, list.join(', '));
    for (const global of ['Array', 'window', 'decodeURIComponent', 'Astro']) {
      check(`does not offer \`${global}\``, !list.includes(global), list.join(', '));
    }
  });

  test('a half-written frontmatter offers nothing rather than throwing', () => {
    check('a half-written frontmatter offers nothing rather than throwing', (() => {
      try {
        return Array.isArray(scopeCompletions({ frontmatter: 'const { a = ' }));
      } catch {
        return false;
      }
    })());
    check('no scope at all is an empty list', scopeCompletions({}).length === 0);
  });

  test('a value carries what it holds', () => {
    const withDetail = scopeCompletions({ frontmatter, imports: [] }).find((c: any) => c.label === 'title');
    check('a value carries what it holds', !!withDetail, JSON.stringify(withDetail));
  });

  test('the same names, drawn as chips', () => {
    const names = new Set(['render', 'content', 'background', 'post', 'items']);
    const chipped = (src: string) => scopeChips(src, names).map((c: any) => src.slice(c.from, c.to));
    check(
      'every value in a boolean is a chip',
      chipped('render && (content || background)').join(',') === 'render,content,background',
      JSON.stringify(chipped('render && (content || background)'))
    );
    check(
      'a path is one chip, not three',
      chipped('post.data.title').join(',') === 'post.data.title',
      JSON.stringify(chipped('post.data.title'))
    );
    check(
      'a call chips the value, not the method',
      chipped('items.map((i) => i.id)').join(',') === 'items',
      JSON.stringify(chipped('items.map((i) => i.id)'))
    );
    check('a name that is not in scope is not a chip', chipped('other && helper()').length === 0);
    check(
      'a word inside a string is not a value',
      chipped('content === "content"').length === 1,
      JSON.stringify(chipped('content === "content"'))
    );
    check('nothing in scope, nothing chipped', scopeChips('render && content', new Set()).length === 0);
  });
});
