// The panel that lists collections, mounted.
// Ported from test/cms-panel.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import CmsPanel from '../../electron-renderer/features/cms/CmsPanel.jsx';

const require = createRequire(fileURLToPath(import.meta.url));
const { readContentConfig, stopAllServices } = require('../../electron-main/content/contentConfig.ts');
const { countEntries, coveredPaths } = require('../../electron-main/content/contentEntries.ts');
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const DEFAULT_FIXTURE = path.join(os.homedir(), 'Downloads', 'awesome-client-main');
const source = path.resolve(process.env.ATOMCRAFTER_CONTENT_FIXTURE || DEFAULT_FIXTURE);
const hasFixture = fs.existsSync(path.join(source, 'src', 'content.config.ts'));

function listCms(root: string) {
  const files: { rel: string; name: string; dir: string; data: unknown }[] = [];
  const walk = (dir: string, rel: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      const entryRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(full, entryRel);
      else if (/\.json$/i.test(entry.name)) {
        try {
          files.push({
            rel: entryRel,
            name: entry.name,
            dir: rel,
            data: JSON.parse(fs.readFileSync(full, 'utf8')),
          });
        } catch {
          /* not our problem here */
        }
      }
    }
  };
  walk(path.join(root, 'src'), '');
  return { files };
}

if (!hasFixture) {
  test.skip(`cms-panel — skipped (no project at ${source})`);
} else describe('cms-panel — collections from JSON and the content config', () => {
  let config: { collections: { name: string; editable: boolean; loader: unknown; error?: string }[]; configPath: string; error?: string };
  let container: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;

  beforeAll(async () => {
    config = await readContentConfig(source, { force: true });
    if (config.error) throw new Error(`cms-panel: could not read the config — ${config.error}`);

    container = document.createElement('div');
    document.body.appendChild(container);
    reactRoot = createRoot(container);
  });

  afterAll(async () => {
    await act(async () => reactRoot.unmount());
    container.remove();
    stopAllServices();
  });

  const contentCollections = async () => ({
    collections: config.collections.map((c) => ({
      name: c.name,
      editable: c.editable,
      loader: c.loader,
      error: c.error || null,
      count: countEntries(source, c),
    })),
    covered: coveredPaths(config.collections),
    configPath: config.configPath,
  });

  const mount = async (bridge: Record<string, unknown>) => {
    vi.stubGlobal('bridge', { onCmsChanged: () => () => {}, ...bridge });
    await act(async () => {
      reactRoot.render(
        React.createElement(CmsPanel, {
          project: { path: source },
          selectedRel: null,
          selectedContent: null,
          currentFile: null,
          refreshKey: Math.random(),
          onSelect: () => {},
          onSelectContent: () => {},
          onOpenSettings: () => {},
          showToast: () => {},
        })
      );
      await settle(80);
    });
  };
  const all = (selector: string) => [...container.querySelectorAll(selector)];
  const text = () => container.textContent;
  const rowNamed = (name: string) =>
    all('.cms-collection').find((node) => node.querySelector('.cms-collection-name')?.textContent === name);

  test('both sources present', async () => {
    await mount({ listCms: async (root: string) => listCms(root), contentCollections });
    expect(!!rowNamed('Content collections'), ['the content group is listed', text() ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/26 collections/.test(rowNamed('Content collections')?.textContent || ''), ['with every collection counted', rowNamed('Content collections')?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/No content found/.test(text() || ''), 'and the project does not read as empty').toBe(true);
    expect(!all('.cms-collection').some((n) => /^Data$/.test(n.querySelector('.cms-collection-name')?.textContent || '')), ['a data file a collection owns is not listed twice', all('.cms-collection').map((n) => n.querySelector('.cms-collection-name')?.textContent).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('the content config cannot be read', async () => {
    await mount({
      listCms: async (root: string) => listCms(root),
      contentCollections: async () => {
        throw new Error('no dependencies installed');
      },
    });
    expect(all('.cms-collection').length > 0, ['a broken content config leaves the JSON files listed', 'the panel went empty because one of its two questions failed'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/No content found/.test(text() || ''), 'and does not claim the project is empty').toBe(true);
  });

  test('an older preload, with no content bridge at all', async () => {
    await mount({ listCms: async (root: string) => listCms(root) });
    expect(all('.cms-collection').length > 0, 'a missing bridge is survivable').toBe(true);
  });

  test('a project with neither', async () => {
    await mount({ listCms: async () => ({ files: [] }), contentCollections: async () => ({ collections: [] }) });
    expect(/No content found/.test(text() || ''), 'an actually empty project says so').toBe(true);
  });
});
