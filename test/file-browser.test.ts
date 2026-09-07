// @vitest-environment node
// Finding a file, and seeing where it lives.
// Ported from test/file-browser.js

import { fuzzyScore, search, buildTree } from '../src/ui/FileBrowser.jsx';

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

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
    check('an empty query matches nothing', search(project, '').length === 0);
    check('and whitespace is the same', search(project, '   ').length === 0);

    const spi = paths(search(project, 'spi'));
    check('letters spread across a path still match', spi.includes('src/pages/index.astro'), JSON.stringify(spi));

    const card = paths(search(project, 'card'));
    check('a filename search finds it', card[0] === 'src/components/Card.astro', JSON.stringify(card));
    check('matching is case-insensitive', paths(search(project, 'CARD'))[0] === 'src/components/Card.astro');

    const css = paths(search(project, 'css'));
    check('an extension finds files of that type', css.includes('src/styles/main.css'), JSON.stringify(css));

    check('a query with a letter too many matches nothing', search(project, 'cardz').length === 0);
    check('and one that is simply absent', search(project, 'zzz').length === 0);

    check(
      'an exact name outranks an incidental match',
      paths(search(project, 'index'))[0].endsWith('index.astro'),
      JSON.stringify(paths(search(project, 'index')))
    );
    check(
      'the shallower of two matches comes first',
      paths(search(project, 'index'))[0] === 'src/pages/index.astro',
      JSON.stringify(paths(search(project, 'index')))
    );

    check('a non-match scores below zero', fuzzyScore('zzz', 'src/pages/index.astro') < 0);
    check('a match scores above it', fuzzyScore('index', 'src/pages/index.astro') > 0);
    const many = Array.from({ length: 500 }, (_, i) => f(`src/pages/page${i}.astro`));
    check('results are capped', search(many, 'page').length <= 60, String(search(many, 'page').length));
  });

  test('the tree', () => {
    const tree = buildTree(project);
    check('top-level folders are found', [...tree.dirs.keys()].join(',') === 'public,src', [...tree.dirs.keys()].join(','));
    check('a loose file stays at the top', tree.files.map((x: { name: string }) => x.name).join(',') === 'package.json');
    check('folders nest', [...tree.dirs.get('src').dirs.keys()].join(',') === 'components,pages,styles');
    check('a folder inside a folder', tree.dirs.get('src').dirs.get('pages').dirs.has('blog'));

    const countFiles = (node: any): number =>
      node.files.length + [...node.dirs.values()].reduce((n: number, d: any) => n + countFiles(d), 0);
    check('no file is lost', countFiles(tree) === project.length, `${countFiles(tree)} of ${project.length}`);

    const pagesFiles = tree.dirs.get('src').dirs.get('pages').files.map((x: { name: string }) => x.name);
    check('files are in name order', pagesFiles.join(',') === 'about.astro,index.astro', pagesFiles.join(','));

    const idx = tree.dirs.get('src').dirs.get('pages').files.find((x: { name: string }) => x.name === 'index.astro');
    check('status is carried onto the row', idx.status === 'M', JSON.stringify(idx));
    check('and the full path with it', idx.path === 'src/pages/index.astro', idx.path);

    check('an empty project builds an empty tree', countFiles(buildTree([])) === 0);
  });
});
