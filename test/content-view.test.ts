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
import ContentView from '../src/panels/ContentView.jsx';

const require = createRequire(fileURLToPath(import.meta.url));
const { readContentConfig, validateEntry, stopAllServices } = require('../electron/contentConfig.js');
const { listEntries, writeEntry, countEntries, coveredPaths } = require('../electron/contentEntries.js');
const frontmatter = require('../electron/formats/frontmatter.js');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const DEFAULT_FIXTURE = path.join(os.homedir(), 'Downloads', 'awesome-client-main');
const source = path.resolve(process.env.STACKI_CONTENT_FIXTURE || DEFAULT_FIXTURE);
const hasFixture = fs.existsSync(path.join(source, 'src', 'content.config.ts'));

describe.skipIf(!hasFixture)('content-view — the editor itself, mounted and used', () => {
  let config: any;
  let root: string;
  let container: HTMLDivElement;
  let reactRoot: ReturnType<typeof createRoot>;

  const collectionNamed = (name: string) => config.collections.find((c: any) => c.name === name);

  beforeAll(async () => {
    config = await readContentConfig(source, { force: true });
    if (config.error) throw new Error(`content-view: could not read the config — ${config.error}`);

    root = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-view-'));
    fs.cpSync(path.join(source, 'src'), path.join(root, 'src'), { recursive: true });

    (HTMLCanvasElement.prototype as any).getContext = () => null;
    (window as any).WebGLRenderingContext = function WebGLRenderingContext() {};

    (window as any).avb = {
      contentEntries: async ({ name }: { name: string }) => ({
        collection: collectionNamed(name),
        ...listEntries(root, collectionNamed(name)),
      }),
      contentTargets: async ({ name }: { name: string }) => ({
        targets: listEntries(root, collectionNamed(name)).entries.map((e: any) => ({ id: e.id, title: e.title })),
      }),
      contentCollections: async () => ({
        collections: config.collections.map((c: any) => ({
          name: c.name,
          editable: c.editable,
          count: countEntries(root, c),
        })),
        covered: coveredPaths(config.collections),
      }),
      writeContentEntry: async ({ entry, edits, body }: { entry: any; edits: any; body: any }) =>
        writeEntry(root, entry, edits, { body }),
      validateContentEntry: async ({ collection, data }: { collection: any; data: any }) =>
        validateEntry(source, { collection, data }),
      contentRenamePlan: async () => ({ move: { kind: 'file' }, pointers: [] }),
      renameContentEntry: async () => ({ ok: true }),
      listAssets: async () => ({ entries: [] }),
      onAssetsChanged: () => () => {},
      onCmsChanged: () => () => {},
    };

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
    delete (window as any).avb;
    delete (window as any).WebGLRenderingContext;
    fs.rmSync(root, { recursive: true, force: true });
    stopAllServices();
  });

  const project = () => ({ path: root });
  const mount = async (name: string) => {
    await act(async () => {
      reactRoot.render(React.createElement(ContentView, { project: project(), name, hidden: false, onClose: () => {} }));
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
    check('blog: entries are listed', all('.cms-item').length === 7, `${all('.cms-item').length} shown`);
    check('blog: the first entry opens', !!find('.cms-detail-title')?.textContent);
    check('blog: required fields are drawn', !!labelled('Title'));
    check('blog: a reference field is a picker', !!labelled('Author')?.querySelector('select'));
    check(
      'blog: the picker offers real entries',
      [...(labelled('Author')?.querySelectorAll('option') || [])].some((o) => /Avery Chen/.test(o.textContent || '')),
      labelled('Author')?.textContent ?? undefined
    );
    check('blog: tags are chips', (labelled('Tags')?.querySelectorAll('.content-chip') || []).length > 0);
    check('blog: the body is editable', !!find('textarea') && /Body/.test(text() || ''));
    check('blog: a bounded field says so', /3–120 characters/.test(labelled('Title')?.textContent || ''));
    check(
      'blog: an absent optional field is offered, not drawn',
      all('.content-add-field').length > 0,
      'every optional field was drawn as an empty box'
    );

    {
      const entry = listEntries(root, collectionNamed('blog')).entries[0];
      const before = fs.readFileSync(path.join(root, entry.file), 'utf8');
      const input = labelled('Title')!.querySelector('input') as HTMLInputElement;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(input, 'A title typed into the editor');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await settle(700);
      });
      const after = fs.readFileSync(path.join(root, entry.file), 'utf8');
      check('blog: typing saves', frontmatter.parseData(after).title === 'A title typed into the editor');
      check(
        'blog: and touches one line',
        before.split('\n').filter((line: string, i: number) => line !== after.split('\n')[i]).length === 1
      );
      check('blog: the body is untouched', frontmatter.parse(before).body === frontmatter.parse(after).body);
    }

    {
      const input = labelled('Title')!.querySelector('input') as HTMLInputElement;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(input, 'ab');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await settle(700);
      });
      check(
        'blog: too short is flagged',
        /At least 3 characters|Too small/.test(labelled('Title')!.textContent || ''),
        labelled('Title')?.textContent ?? undefined
      );
    }
  });

  test('landingPages: a union of blocks', async () => {
    await mount('landingPages');
    check('landingPages: entries listed', all('.cms-item').length === 3);
    check('landingPages: blocks are a repeater', all('.cms-repeat-row').length > 1);
    check(
      'landingPages: each block says which kind it is',
      /Hero|Features|Cta/i.test(all('.cms-repeat-row')[0]?.textContent || ''),
      all('.cms-repeat-row')[0]?.textContent ?? undefined
    );
  });

  test('siteSettings: an entry-level union', async () => {
    await mount('siteSettings');
    check('siteSettings: the kind is a switcher', !!find('.content-union-head select'));
    check(
      'siteSettings: with every kind offered',
      (find('.content-union-head select')?.querySelectorAll('option') || []).length === 5
    );
  });

  test('releases: read-only collections', async () => {
    await mount('releases');
    check('releases: nothing to edit', all('.cms-item').length === 0);
    check('releases: and it says why', /rebuilt from scratch|read-only|built by a loader/i.test(text() || ''));
  });

  test('faqs: a parser-shaped collection', async () => {
    await mount('faqs');
    check('faqs: entries are flattened out of their groups', all('.cms-item').length === 8);
    check('faqs: the parser is declared', /parsed by a function/i.test(text() || ''));
    check(
      'faqs: a field the parser invented is marked',
      /from the parser/i.test(text() || ''),
      'category fields were shown as if they were editable'
    );
  });

  test('legal: no schema at all', async () => {
    await mount('legal');
    check('legal: frontmatter is still editable', all('.cms-field').length > 0);
    check('legal: it says what it is', /Frontmatter/.test(text() || ''));
  });
});
