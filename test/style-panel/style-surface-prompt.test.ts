import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import EmbedEditor from '../../electron-renderer/features/style-panel/EmbedEditor.tsx';
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts';
import {
  pageHasStyleSurface,
  styleBlockTarget,
  stylesheetRel,
} from '../../electron-renderer/features/style-panel/lib/style-surface.ts';
import { appendCssImport, cssImportStatement } from '../../electron-renderer/client/page/cssImport.ts';
import type { Node } from '../../engine/page/node.ts';
import { insertNode, newId } from '../../engine/page/pageModel.ts';
import { parsePage } from '../../engine/astro/parsePage.ts';
import { serializePage } from '../../engine/astro/print.ts';

describe('style surface prompt', () => {
  test('a page with no stylesheet and no style block offers to create one', async () => {
    vi.stubGlobal('bridge', {
      listStyleFiles: async () => ({ files: [] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      listAssets: async () => ({ entries: [] }),
      readStyleFile: async () => ({ css: '' }),
      writeStyleFile: async () => ({ ok: true }),
    });

    useStyleStore.getState().setHostData({
      projectPath: '/p',
      nodes: [{ id: 'html', kind: 'element', name: 'html', props: {}, children: [] }],
      selectedId: 'html',
      files: [],
      astroFiles: [],
      renderedClasses: [],
    });
    useStyleStore.getState().setHostCallbacks({ pathOf: () => '0' });

    const created = { sheet: 0, block: 0 };
    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
    await act(async () => {
      reactRoot.render(React.createElement(EmbedEditor, {
        hasStyleSurface: false,
        onCreateStylesheet: () => { created.sheet += 1; },
        onCreateStyleBlock: () => { created.block += 1; },
      }));
    });

    const button = (name: string) => [...host.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === name);
    const sheet = button('Create a stylesheet');
    const block = button('Create a style block');
    expect(sheet, 'the empty page offers to create a stylesheet').toBeTruthy();
    expect(block, 'the empty page offers to create a style block').toBeTruthy();
    expect(host.querySelector('[aria-label="Add a selector"]'), 'the selector editor stays hidden').toBeNull();

    await act(async () => { sheet?.click(); });
    await act(async () => { block?.click(); });
    expect(created.sheet, 'creating a stylesheet runs the page action').toBe(1);
    expect(created.block, 'creating a style block runs the page action').toBe(1);

    await act(async () => { reactRoot.unmount(); });
    host.remove();
  });

  test('a css import or a style block is a surface, and a new sheet is imported from the page', () => {
    const page = (extra: string, nodes: Node[] = []) => ({ imports: [], extraFrontmatter: extra, nodes });
    expect(pageHasStyleSurface(page('')), 'a bare page has no surface').toBe(false);
    expect(pageHasStyleSurface(page("import '../styles/styles.css';")), 'a css import is a surface').toBe(true);
    expect(pageHasStyleSurface(page('', [
      { id: 'html', kind: 'element', name: 'html', children: [
        { id: 'head', kind: 'element', name: 'head', children: [
          { id: 's', kind: 'raw', name: 'style', inner: '' },
        ] },
      ] },
    ])), 'a style block is a surface').toBe(true);

    expect(stylesheetRel([]), 'the first sheet is src/styles/styles.css').toBe('src/styles/styles.css');
    expect(stylesheetRel(['src/styles/styles.css']), 'an existing sheet is left alone').toBe('src/styles/styles-2.css');
    expect(cssImportStatement('src/pages/index.astro', 'src/styles/styles.css')).toBe("import '../styles/styles.css';");
    expect(appendCssImport('const ready = true;', "import '../styles/styles.css';")).toBe(
      "const ready = true;\nimport '../styles/styles.css';\n",
    );

    const nodes: Node[] = [
      { id: 'html', kind: 'element', name: 'html', children: [
        { id: 'head', kind: 'element', name: 'head', children: [] },
        { id: 'body', kind: 'element', name: 'body', children: [] },
      ] },
    ];
    expect(styleBlockTarget(nodes)).toEqual({ parentId: 'head', index: 0 });
  });

  test('a css import above a component import is a surface', () => {
    const parsed = parsePage(`---
import '../styles/verify.css';
import Card from '../components/Card.astro';
---
<html lang="en">
  <head><title>Verify</title></head>
  <body><Card>Verify</Card></body>
</html>
`);
    if (!parsed.editable || !parsed.model) throw new Error('page did not parse');
    expect(pageHasStyleSurface(parsed.model)).toBe(true);
  });

  test('inserting a style block lands in head and leaves one document', () => {
    const parsed = parsePage(`---
---
<html lang="en">
  <head><title>Verify</title></head>
  <body><h1>Verify</h1></body>
</html>
`);
    if (!parsed.editable || !parsed.model) throw new Error('page did not parse');
    const id = newId();
    const next = insertNode(
      parsed.model,
      { id, kind: 'raw', name: 'style', props: {}, inner: '' },
      styleBlockTarget(parsed.model.nodes),
    );
    const text = serializePage(next.model);
    expect(text.match(/<html/g)?.length, text).toBe(1);
    expect(text).toContain('<style></style>');
    expect(text.indexOf('<style>')).toBeLessThan(text.indexOf('</head>'));
  });
});
