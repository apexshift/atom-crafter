import { describe, it, expect } from 'vitest';

// Unit-test the route tree building function extracted inline.
// The function lives inside SiteMapPanel but its logic is testable with a pure extraction.

interface RouteNode {
  segment: string;
  isDynamic: boolean;
  fullPath: string;
  page: { path: string; name: string; route: string } | null;
  children: RouteNode[];
}

function buildRouteTree(pages: { path: string; name: string; route: string }[]): RouteNode {
  const root: RouteNode = { segment: '/', isDynamic: false, fullPath: '/', page: null, children: [] };
  for (const page of pages) {
    const route = page.route.replace(/\/$/, '') || '/';
    const parts = route === '/' ? [] : route.split('/').filter(Boolean);
    let node = root;
    let current = '';
    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i]!;
      current += '/' + seg;
      let child = node.children.find((c) => c.segment === seg);
      if (!child) {
        child = { segment: seg, isDynamic: seg.startsWith('[') && seg.endsWith(']'), fullPath: current, page: null, children: [] };
        node.children.push(child);
      }
      node = child;
    }
    if (route === '/') { root.page = page; } else { node.page = page; }
  }
  return root;
}

describe('buildRouteTree', () => {
  it('handles the root page', () => {
    const pages = [{ path: '/p/index.astro', name: 'index.astro', route: '/' }];
    const tree = buildRouteTree(pages);
    expect(tree.page?.route).toBe('/');
    expect(tree.children).toHaveLength(0);
  });

  it('nests segments correctly', () => {
    const pages = [
      { path: '/p/about.astro', name: 'about.astro', route: '/about' },
      { path: '/p/blog/index.astro', name: 'blog/index.astro', route: '/blog' },
      { path: '/p/blog/[slug].astro', name: 'blog/[slug].astro', route: '/blog/[slug]' },
    ];
    const tree = buildRouteTree(pages);
    expect(tree.children).toHaveLength(2);
    const blog = tree.children.find((c) => c.segment === 'blog')!;
    expect(blog.children).toHaveLength(1);
    expect(blog.children[0]!.segment).toBe('[slug]');
    expect(blog.children[0]!.isDynamic).toBe(true);
  });

  it('marks dynamic segments', () => {
    const pages = [{ path: '/p/[id].astro', name: '[id].astro', route: '/[id]' }];
    const tree = buildRouteTree(pages);
    expect(tree.children[0]!.isDynamic).toBe(true);
  });

  it('returns empty children for empty pages', () => {
    const tree = buildRouteTree([]);
    expect(tree.page).toBeNull();
    expect(tree.children).toHaveLength(0);
  });
});
