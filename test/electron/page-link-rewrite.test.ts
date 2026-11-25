// @vitest-environment node
// rewritePageReferences is a pure source-to-source function. These cases are
// the ones a disk rename hides: slash variants, extension-preserving imports,
// and a second run that must change nothing.

import path from 'node:path';
import { rewritePageReferences, type PageLinkRewriteContext } from '../../electron/parse/pageLinkRewrite.ts';

const root = path.join('/proj', 'src');
const about = path.join(root, 'pages', 'about.astro');
const team = path.join(root, 'pages', 'team.astro');
const nav = path.join(root, 'layouts', 'Nav.astro');

function ctx(importerPath: string, oldRoutes: string[] = ['/about', '/about/']): PageLinkRewriteContext {
  return {
    importerPath,
    oldPagePath: about,
    newPagePath: team,
    oldRoutes,
    newRoute: '/team',
  };
}

const source = [
  '---',
  "import About from '../pages/about';",
  "export { Bio } from '../pages/about.astro';",
  '---',
  '<a href="/about">About</a>',
  '<a href="/about/">Slash</a>',
  '<Link href="/about">Link</Link>',
  '<a href="/about-us">Us</a>',
  '<a href="/about/team">Nested</a>',
  "<a href={'/about'}>Expr</a>",
  '[about](/about)',
  '',
].join('\n');

describe('rewritePageReferences', () => {
  test('rewrites exact href variants and relative specifiers, then changes nothing on a second run', () => {
    const once = rewritePageReferences(source, ctx(nav));
    expect(once).toBe(
      [
        '---',
        "import About from '../pages/team';",
        "export { Bio } from '../pages/team.astro';",
        '---',
        '<a href="/team">About</a>',
        '<a href="/team">Slash</a>',
        '<Link href="/team">Link</Link>',
        '<a href="/about-us">Us</a>',
        '<a href="/about/team">Nested</a>',
        "<a href={'/about'}>Expr</a>",
        '[about](/about)',
        '',
      ].join('\n')
    );
    expect(rewritePageReferences(once, ctx(nav))).toBe(once);
  });

  test('leaves a dynamic route and a file the compiler cannot parse alone', () => {
    const href = '<a href="/blog/1">Post</a>\n';
    expect(rewritePageReferences(href, ctx(nav, []))).toBe(href);
    const broken = '<a href="/about">\0';
    expect(rewritePageReferences(broken, ctx(nav))).toBe(broken);
  });
});
