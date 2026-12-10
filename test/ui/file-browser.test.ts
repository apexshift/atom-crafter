// @vitest-environment node
// Finding a file, and seeing where it lives.
// Ported from test/file-browser.js

import { fuzzyScore, search, buildTree } from '../../electron-renderer/primitives/ui/FileBrowser.jsx';
const f = (p: string, status: string | null = null) => ({ path: p, status });
const project = [
  f('src/pages/index.astro', 'M'),
  f('src/pages/about.astro'),
  f('src/pages/blog/index.astro'),
  f('src/components/Card.astro', 'A'),
  f('src/components/Nav.astro'),
  f('src/styles/main.css'),
  f('public/logo.svg'),
  f('package.json'),
];
const paths = (list: { path: string }[]) => list.map((x) => x.path);

describe('file-browser — finding a file, and seeing where it lives', () => {
  test('searching', () => {
    expect(search(project, '').length === 0, 'an empty query matches nothing').toBe(true);
    expect(search(project, '   ').length === 0, 'and whitespace is the same').toBe(true);

    const spi = paths(search(project, 'spi'));
    expect(spi.includes('src/pages/index.astro'), ['letters spread across a path still match', JSON.stringify(spi)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const card = paths(search(project, 'card'));
    expect(card[0] === 'src/components/Card.astro', ['a filename search finds it', JSON.stringify(card)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(paths(search(project, 'CARD'))[0] === 'src/components/Card.astro', 'matching is case-insensitive').toBe(true);

    const css = paths(search(project, 'css'));
    expect(css.includes('src/styles/main.css'), ['an extension finds files of that type', JSON.stringify(css)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(search(project, 'cardz').length === 0, 'a query with a letter too many matches nothing').toBe(true);
    expect(search(project, 'zzz').length === 0, 'and one that is simply absent').toBe(true);

    expect(paths(search(project, 'index'))[0].endsWith('index.astro'), ['an exact name outranks an incidental match', JSON.stringify(paths(search(project, 'index')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(paths(search(project, 'index'))[0] === 'src/pages/index.astro', ['the shallower of two matches comes first', JSON.stringify(paths(search(project, 'index')))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(fuzzyScore('zzz', 'src/pages/index.astro') < 0, 'a non-match scores below zero').toBe(true);
    expect(fuzzyScore('index', 'src/pages/index.astro') > 0, 'a match scores above it').toBe(true);
    const many = Array.from({ length: 500 }, (_, i) => f(`src/pages/page${i}.astro`));
    expect(search(many, 'page').length <= 60, ['results are capped', String(search(many, 'page').length)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the tree', () => {
    const tree = buildTree(project);
    expect([...tree.dirs.keys()].join(',') === 'public,src', ['top-level folders are found', [...tree.dirs.keys()].join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(tree.files.map((x: { name: string }) => x.name).join(',') === 'package.json', 'a loose file stays at the top').toBe(true);
    const src = tree.dirs.get('src');
    expect(src != null, 'src folder exists').toBe(true);
    if (!src) return;
    expect([...src.dirs.keys()].join(',') === 'components,pages,styles', 'folders nest').toBe(true);
    const pages = src.dirs.get('pages');
    expect(pages != null, 'pages folder exists').toBe(true);
    if (!pages) return;
    expect(pages.dirs.has('blog'), 'a folder inside a folder').toBe(true);

    type TreeLike = { files: unknown[]; dirs: Map<string, TreeLike> };
    const countFiles = (node: TreeLike): number =>
      node.files.length + [...node.dirs.values()].reduce((n, d) => n + countFiles(d), 0);
    expect(countFiles(tree) === project.length, ['no file is lost', `${countFiles(tree)} of ${project.length}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const pagesFiles = pages.files.map((x: { name: string }) => x.name);
    expect(pagesFiles.join(',') === 'about.astro,index.astro', ['files are in name order', pagesFiles.join(',')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const idx = pages.files.find((x: { name: string }) => x.name === 'index.astro');
    expect(idx != null, 'index.astro is present').toBe(true);
    if (!idx) return;
    expect(idx.status === 'M', ['status is carried onto the row', JSON.stringify(idx)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(idx.path === 'src/pages/index.astro', ['and the full path with it', idx.path].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(countFiles(buildTree([])) === 0, 'an empty project builds an empty tree').toBe(true);
  });
});
