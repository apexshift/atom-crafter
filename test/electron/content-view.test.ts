// @vitest-environment jsdom
// The editor itself, mounted and used.
//
// Everything else in this suite tests a layer: what the config says, what a
// file survives, what a field descriptor means. This one puts them together the
// way the app does — the real React panel, bound to the real main-process
// modules through a stand-in for the preload bridge, over a copy of a real
// project. Typing in it writes to disk, and what lands on disk is checked.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import ContentView from '../../electron-renderer/features/cms/ContentView.jsx';

const require = createRequire(fileURLToPath(import.meta.url));
type ContentCollection = { name: string; editable: boolean; [key: string]: unknown };
type ContentConfig = { collections: ContentCollection[]; error?: string };
function requireContentConfig() {
  const _m = require('../../electron-main/content/contentConfig.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    readContentConfig: (src: string, opts: { force: boolean }) => Promise<ContentConfig>;
    validateEntry: (src: string, opts: { collection: ContentCollection; data: unknown }) => Promise<unknown>;
    stopAllServices: () => void;
  };
}
const { readContentConfig, validateEntry, stopAllServices } = requireContentConfig();
function requireContentEntries() {
  const _m = require('../../electron-main/content/contentEntries.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    listEntries: (root: string, col: ContentCollection) => { entries: { id: string; title: string; file: string }[] };
    writeEntry: (root: string, entry: unknown, edits: unknown, opts: { body: unknown }) => Promise<unknown>;
    countEntries: (root: string, col: ContentCollection) => number;
    coveredPaths: (cols: ContentCollection[]) => string[];
  };
}
const { listEntries, writeEntry, countEntries, coveredPaths } = requireContentEntries();
function requireFrontmatter() {
  const _m = require('../../engine/formats/frontmatter.ts');
  if (typeof _m !== 'object') throw new Error('expected module');
  if (_m === null) throw new Error('expected module');
  return _m as {
    parse: (src: string) => { body: string };
    parseData: (src: string) => Record<string, unknown>;
  };
}
const frontmatter = requireFrontmatter();
function asLoose(c: unknown): React.ComponentType<Record<string, unknown>> {
  if (typeof c !== 'function') throw new Error('expected component');
  return c as React.ComponentType<Record<string, unknown>>;
}
const settle = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const DEFAULT_FIXTURE = path.join(os.homedir(), 'Downloads', 'awesome-client-main');
const source = path.resolve(process.env.ATOMCRAFTER_CONTENT_FIXTURE || DEFAULT_FIXTURE);
const hasFixture = fs.existsSync(path.join(source, 'src', 'content.config.ts'));

describe.skipIf(!hasFixture)('content-view — the editor itself, mounted and used', () => {
  let config: ContentConfig;
  let root: string;
  let container: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;

  const collectionNamed = (name: string) => config.collections.find((c) => c.name === name);

  beforeAll(async () => {
    config = await readContentConfig(source, { force: true });
    if (config.error) throw new Error(`content-view: could not read the config — ${config.error}`);

    root = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-view-'));
    fs.cpSync(path.join(source, 'src'), path.join(root, 'src'), { recursive: true });

    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: () => null });
    vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {});

    vi.stubGlobal('bridge', {
      contentEntries: async ({ name }: { name: string }) => ({
        collection: collectionNamed(name),
        ...listEntries(root, collectionNamed(name)!),
      }),
      contentTargets: async ({ name }: { name: string }) => ({
        targets: listEntries(root, collectionNamed(name)!).entries.map((e) => ({ id: e.id, title: e.title })),
      }),
      contentCollections: async () => ({
        collections: config.collections.map((c) => ({
          name: c.name,
          editable: c.editable,
          count: countEntries(root, c),
        })),
        covered: coveredPaths(config.collections),
      }),
      writeContentEntry: async ({ entry, edits, body }: { entry: unknown; edits: unknown; body: unknown }) =>
        writeEntry(root, entry, edits, { body }),
      validateContentEntry: async ({ collection, data }: { collection: ContentCollection; data: unknown }) =>
        validateEntry(source, { collection, data }),
      contentRenamePlan: async () => ({ move: { kind: 'file' }, pointers: [] }),
      renameContentEntry: async () => ({ ok: true }),
      listAssets: async () => ({ entries: [] }),
      onAssetsChanged: () => () => {},
      onCmsChanged: () => () => {},
    });

    container = document.createElement('div');
    container.id = 'root';
    document.body.appendChild(container);
    reactRoot = createRoot(container);
  });

  afterAll(async () => {
    await act(async () => {
      reactRoot.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
    fs.rmSync(root, { recursive: true, force: true });
    stopAllServices();
  });

  const project = () => ({ path: root });
  const mount = async (name: string) => {
    await act(async () => {
      reactRoot.render(React.createElement(asLoose(ContentView), { project: project(), name, hidden: false, onClose: () => {} }));
      await settle(60);
    });
  };
  const text = () => container.textContent;
  const find = (selector: string) => container.querySelector(selector);
  const all = (selector: string) => [...container.querySelectorAll(selector)];
  const labelled = (label: string) =>
    all('.cms-field').find((node) => node.querySelector('label')?.textContent?.replace('*', '').trim() === label);

  test('blog: entries, fields, and typing', async () => {
    await mount('blog');
    expect(all('.cms-item').length === 7, ['blog: entries are listed', `${all('.cms-item').length} shown`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!!find('.cms-detail-title')?.textContent, 'blog: the first entry opens').toBe(true);
    expect(!!labelled('Title'), 'blog: required fields are drawn').toBe(true);
    expect(!!labelled('Author')?.querySelector('select'), 'blog: a reference field is a picker').toBe(true);
    expect([...(labelled('Author')?.querySelectorAll('option') || [])].some((o) => /Avery Chen/.test(o.textContent || '')), ['blog: the picker offers real entries', labelled('Author')?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect((labelled('Tags')?.querySelectorAll('.content-chip') || []).length > 0, 'blog: tags are chips').toBe(true);
    expect(!!find('textarea') && /Body/.test(text() || ''), 'blog: the body is editable').toBe(true);
    expect(/3–120 characters/.test(labelled('Title')?.textContent || ''), 'blog: a bounded field says so').toBe(true);
    expect(all('.content-add-field').length > 0, ['blog: an absent optional field is offered, not drawn', 'every optional field was drawn as an empty box'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    {
      const entry = listEntries(root, collectionNamed('blog')!).entries[0];
      const before = fs.readFileSync(path.join(root, entry.file), 'utf8');
      const input = labelled('Title')!.querySelector<HTMLInputElement>('input')!;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(input, 'A title typed into the editor');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await settle(700);
      });
      const after = fs.readFileSync(path.join(root, entry.file), 'utf8');
      expect(frontmatter.parseData(after).title === 'A title typed into the editor', 'blog: typing saves').toBe(true);
      expect(before.split('\n').filter((line, i) => line !== after.split('\n')[i]).length === 1, 'blog: and touches one line').toBe(true);
      expect(frontmatter.parse(before).body === frontmatter.parse(after).body, 'blog: the body is untouched').toBe(true);
    }

    {
      const input = labelled('Title')!.querySelector<HTMLInputElement>('input')!;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(input, 'ab');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await settle(700);
      });
      expect(/At least 3 characters|Too small/.test(labelled('Title')!.textContent || ''), ['blog: too short is flagged', labelled('Title')?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('landingPages: a union of blocks', async () => {
    await mount('landingPages');
    expect(all('.cms-item').length === 3, 'landingPages: entries listed').toBe(true);
    expect(all('.cms-repeat-row').length > 1, 'landingPages: blocks are a repeater').toBe(true);
    expect(/Hero|Features|Cta/i.test(all('.cms-repeat-row')[0]?.textContent || ''), ['landingPages: each block says which kind it is', all('.cms-repeat-row')[0]?.textContent ?? undefined].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('siteSettings: an entry-level union', async () => {
    await mount('siteSettings');
    expect(!!find('.content-union-head select'), 'siteSettings: the kind is a switcher').toBe(true);
    expect((find('.content-union-head select')?.querySelectorAll('option') || []).length === 5, 'siteSettings: with every kind offered').toBe(true);
  });

  test('releases: read-only collections', async () => {
    await mount('releases');
    expect(all('.cms-item').length === 0, 'releases: nothing to edit').toBe(true);
    expect(/rebuilt from scratch|read-only|built by a loader/i.test(text() || ''), 'releases: and it says why').toBe(true);
  });

  test('faqs: a parser-shaped collection', async () => {
    await mount('faqs');
    expect(all('.cms-item').length === 8, 'faqs: entries are flattened out of their groups').toBe(true);
    expect(/parsed by a function/i.test(text() || ''), 'faqs: the parser is declared').toBe(true);
    expect(/from the parser/i.test(text() || ''), ['faqs: a field the parser invented is marked', 'category fields were shown as if they were editable'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('legal: no schema at all', async () => {
    await mount('legal');
    expect(all('.cms-field').length > 0, 'legal: frontmatter is still editable').toBe(true);
    expect(/Frontmatter/.test(text() || ''), 'legal: it says what it is').toBe(true);
  });
});
