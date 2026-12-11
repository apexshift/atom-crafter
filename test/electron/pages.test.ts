// @vitest-environment node
// Pages as a capability: register, routeForPage, cleanup. The seam is the
// three exports plus a plain Host bag — ipcMain is stubbed so register does
// not throw, and is not the thing under test.

import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { PageModel } from '../../shared/domain/pageModel.ts';
import { childrenOf, type ElementNode, type Node } from '../../shared/domain/pageNode.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const require = createRequire(import.meta.url);
type NodeModule = typeof import('module') & { prototype: { require: (id: string) => unknown } };
function requireModule(): NodeModule {
  const _m = require('module');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as NodeModule;
}
const Module = requireModule();
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');

// Strip types to CJS so `import { ipcMain } from 'electron'` becomes a require
// the stub below can intercept (the transpile hook in test/loadElectronTs.cjs).
installTsLoader();

const templateHandlers: Record<string, (event: { returnValue?: unknown }, ...args: unknown[]) => void> = {};
const invokeHandlers: Record<string, (event: unknown, payload: unknown) => unknown> = {};
const electronStub = {
  ipcMain: {
    handle(channel: string, fn: (event: unknown, payload: unknown) => unknown) {
      invokeHandlers[channel] = fn;
    },
    on(channel: string, fn: (event: { returnValue?: unknown }, ...args: unknown[]) => void) {
      templateHandlers[channel] = fn;
    },
  },
};
const realRequire = Module.prototype.require;
Module.prototype.require = function (this: unknown, id: string) {
  return id === 'electron' ? electronStub : realRequire.call(this, id);
};
type PagesModule = {
  registerPages: (bag: {
    send: (channel: string, payload?: unknown) => void;
    projectRoot: () => string | null;
    getWindow: () => null;
  }) => void;
  cleanupPages: () => void;
  routeForPage: (pagePath: string) => string;
  writePageText: (pagePath: string, text: string, baseDigest?: string | null) => { ok: boolean };
};
function requirePages(): PagesModule {
  const _m = require('../../electron-main/parse/pages.ts');
  if (typeof _m !== 'object' && typeof _m !== 'function') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as PagesModule;
}
const {
  registerPages,
  cleanupPages,
  routeForPage,
  writePageText,
} = requirePages();

type ProjectFsModule = { projectFs: { write: (root: string, rel: string, bytes: Uint8Array, options?: unknown) => unknown } };
function requireProjectFs(): ProjectFsModule {
  const _m = require('../../electron-main/documents/projectFs.ts');
  if (typeof _m !== 'object' || _m === null) throw new Error('expected projectFs');
  if (!('projectFs' in _m)) throw new Error('expected projectFs');
  return _m as ProjectFsModule;
}
Module.prototype.require = realRequire;
restoreTsLoader();

function bag(overrides: Partial<{
  send: (channel: string, payload?: unknown) => void;
  projectRoot: () => string | null;
  getWindow: () => null;
}> = {}) {
  return {
    send: overrides.send || (() => {}),
    projectRoot: overrides.projectRoot || (() => null),
    getWindow: overrides.getWindow || (() => null),
  };
}

function payloadStyles(p: unknown): boolean | undefined {
  if (typeof p !== 'object') return undefined;
  if (p === null) return undefined;
  if (!('styles' in p)) return undefined;
  const v = (p as { styles: unknown }).styles;
  return typeof v === 'boolean' ? v : undefined;
}

const dirs: string[] = [];

function invoke(channel: string, payload: unknown): unknown {
  const run = invokeHandlers[channel];
  return run ? run(null, payload) : Promise.reject(new Error(`${channel} is not registered`));
}

function isPageRead(read: unknown): read is { model: PageModel; digest: string } {
  return typeof read === 'object' && read !== null && 'model' in read && 'digest' in read && typeof read.digest === 'string';
}

function findSection(nodes: Node[] | undefined): ElementNode | null {
  for (const n of nodes ?? []) {
    const found = n.kind === 'element' && n.name === 'section' ? n : findSection(childrenOf(n) ?? undefined);
    if (found) return found;
  }
  return null;
}

function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-pages-cap-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'src', 'pages', 'blog'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'pages', 'index.astro'), '<h1>home</h1>\n');
  fs.writeFileSync(path.join(dir, 'src', 'pages', 'blog', 'index.astro'), '<h1>blog</h1>\n');
  fs.writeFileSync(path.join(dir, 'src', 'pages', 'blog', 'post.astro'), '<h1>post</h1>\n');
  fs.writeFileSync(path.join(dir, 'outside.astro'), '<h1>nope</h1>\n');
  return dir;
}

afterEach(() => {
  cleanupPages();
  for (const dir of dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('pages — page:* and pagefolder:* handles, as a capability', () => {
  test('register and cleanup do not need a window or a live project', () => {
    registerPages(bag());
    expect(() => cleanupPages(), 'cleanup after register does not throw').not.toThrow();
    expect(() => cleanupPages(), 'and a second call is still safe').not.toThrow();
  });

  test('template:serializeNodes / parseTemplate sync handlers round-trip a fragment', () => {
    registerPages(bag());
    const serialize = templateHandlers['template:serializeNodes'];
    const parse = templateHandlers['template:parseTemplate'];
    expect(typeof serialize).toBe('function');
    expect(typeof parse).toBe('function');

    type ParseResult = { ok: boolean; value?: { clean?: boolean; nodes?: Array<{ name?: string }> } };
    const parseEvent: { returnValue?: ParseResult } = {};
    parse(parseEvent, '<div class="x">hi</div>');
    expect(parseEvent.returnValue?.ok).toBe(true);
    expect(parseEvent.returnValue?.value?.clean).toBe(true);
    expect(parseEvent.returnValue?.value?.nodes?.[0]?.name).toBe('div');

    const serEvent: { returnValue?: { ok?: boolean; value?: string } } = {};
    serialize(serEvent, parseEvent.returnValue?.value?.nodes);
    expect(serEvent.returnValue?.ok).toBe(true);
    expect(serEvent.returnValue?.value).toContain('<div');
    expect(serEvent.returnValue?.value).toContain('class="x"');
    expect(serEvent.returnValue?.value).toContain('hi');
  });

  test('page:write returns the source it wrote, so the editor can keep the code dock current (#758)', async () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const pagePath = path.join(dir, 'src', 'pages', 'index.astro');
    fs.writeFileSync(pagePath, '<h1>home</h1>');
    const read: unknown = await invoke('page:read', pagePath);
    if (typeof read !== 'object' || read === null || !('model' in read)) throw new Error('expected a page read');

    const baseDigest = 'digest' in read && typeof read.digest === 'string' ? read.digest : null;
    const res: unknown = await invoke('page:write', { pagePath, intents: [{ kind: 'set-page', model: read.model }], baseDigest });

    if (typeof res !== 'object' || res === null || !('source' in res)) throw new Error('expected a source in the write result');
    expect(res.source).toBe(fs.readFileSync(pagePath, 'utf8'));
    expect(res.source, 'an unchanged page keeps its disk bytes').toBe('<h1>home</h1>');
  });

  test('page:write returns a conflict when an outside edit left the page unparseable', async () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const pagePath = path.join(dir, 'src', 'pages', 'index.astro');
    const read: unknown = await invoke('page:read', pagePath);
    if (!isPageRead(read)) throw new Error('expected an editable page read');
    const broken = '<h1>home</h1>\n{items.map((x) =>\n';
    fs.writeFileSync(pagePath, broken);

    const res: unknown = await invoke('page:write', { pagePath, intents: [{ kind: 'set-page', model: read.model }], baseDigest: read.digest });

    expect(res).toMatchObject({ ok: false, code: 'conflict', diskText: broken });
    expect(fs.readFileSync(pagePath, 'utf8')).toBe(broken);
  });

  test('page:write of one class edit leaves every other byte as it was on disk', async () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const pagePath = path.join(dir, 'src', 'pages', 'index.astro');
    const disk = fs.readFileSync(path.join(__dirname, '..', 'corpus', 'full-page.astro'), 'utf8');
    fs.writeFileSync(pagePath, disk);
    const read: unknown = await invoke('page:read', pagePath);
    if (!isPageRead(read)) throw new Error('expected an editable page read');
    const hero = findSection(read.model.nodes);
    if (hero === null) throw new Error('expected the hero section');
    hero.props = { ...hero.props, class: { type: 'string', value: 'hero wide' } };

    const res: unknown = await invoke('page:write', { pagePath, intents: [{ kind: 'set-page', model: read.model }], baseDigest: read.digest });

    const at = disk.indexOf('class="hero"') + 'class="hero'.length;
    expect(res).toMatchObject({ ok: true });
    expect(fs.readFileSync(pagePath, 'utf8')).toBe(disk.slice(0, at) + ' wide' + disk.slice(at));
  });

  test('page:write rejects an intent of unknown kind and leaves the file untouched', async () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const pagePath = path.join(dir, 'src', 'pages', 'index.astro');
    const read: unknown = await invoke('page:read', pagePath);
    if (!isPageRead(read)) throw new Error('expected an editable page read');

    await expect(invoke('page:write', { pagePath, intents: [{ kind: 'replace-file', text: 'x' }], baseDigest: read.digest })).rejects.toThrow(/kind must be/);
    expect(fs.readFileSync(pagePath, 'utf8')).toBe('<h1>home</h1>\n');
  });

  test.each([
    ['a nested node of unknown kind', { id: 'w', kind: 'widget' }],
    ['a text node without a value', { id: 't', kind: 'text' }],
    ['an element without a name', { id: 'e', kind: 'element' }],
    ['a prop that is not a PropValue', { id: 'a', kind: 'element', name: 'a', props: { href: 'raw' } }],
    ['a map without children', { id: 'm', kind: 'map', head: 'xs.map((x) =>' }],
  ])('page:write rejects %s and leaves the file untouched', async (_label, child) => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const pagePath = path.join(dir, 'src', 'pages', 'index.astro');
    const readPage = invokeHandlers['page:read'];
    const writePage = invokeHandlers['page:write'];
    if (readPage === undefined || writePage === undefined) throw new Error('page handles are not registered');
    const read: unknown = await readPage(null, pagePath);
    if (typeof read !== 'object' || read === null || !('digest' in read)) throw new Error('expected a page read');
    const model = { imports: [], nodes: [{ id: 'root', kind: 'element', name: 'div', children: [child] }] };

    await expect(writePage(null, { pagePath, intents: [{ kind: 'set-page', model }], baseDigest: read.digest })).rejects.toThrow(/Malformed page model/);
    expect(fs.readFileSync(pagePath, 'utf8')).toBe('<h1>home</h1>\n');
  });

  test('page:write returns a conflict and keeps the external edit until overwrite', async () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const pagePath = path.join(dir, 'src', 'pages', 'index.astro');
    fs.writeFileSync(pagePath, '<h1>home</h1>\n');
    const readPage = invokeHandlers['page:read'];
    const writePage = invokeHandlers['page:write'];
    if (readPage === undefined || writePage === undefined) throw new Error('page handles are not registered');
    const read: unknown = await readPage(null, pagePath);
    if (typeof read !== 'object' || read === null || !('model' in read) || !('digest' in read)) {
      throw new Error('expected a page read with a digest');
    }
    if (typeof read.digest !== 'string') throw new Error('expected a digest string');
    const external = '<h1>external</h1>\n';
    fs.writeFileSync(pagePath, external);
    const conflict: unknown = await writePage(null, {
      pagePath,
      intents: [{ kind: 'set-page', model: read.model }],
      baseDigest: read.digest,
    });
    if (typeof conflict !== 'object' || conflict === null || !('code' in conflict)) {
      throw new Error('expected a write result');
    }
    expect(conflict).toMatchObject({
      ok: false,
      code: 'conflict',
      localText: '<h1>home</h1>\n',
      diskText: external,
    });
    expect(fs.readFileSync(pagePath, 'utf8')).toBe(external);
    if (!('diskDigest' in conflict) || typeof conflict.diskDigest !== 'string') {
      throw new Error('expected the disk digest');
    }
    const overwritten: unknown = await writePage(null, {
      pagePath,
      intents: [{ kind: 'set-page', model: read.model }],
      baseDigest: conflict.diskDigest,
    });
    if (typeof overwritten !== 'object' || overwritten === null || !('ok' in overwritten)) {
      throw new Error('expected a write result');
    }
    expect(overwritten.ok).toBe(true);
    expect(fs.readFileSync(pagePath, 'utf8')).not.toBe(external);
    if ('source' in overwritten && typeof overwritten.source === 'string') {
      expect(fs.readFileSync(pagePath, 'utf8')).toBe(overwritten.source);
    }
  });

  test('cleanup without register is also fine', () => {
    expect(() => cleanupPages(), 'afterEach may call cleanup with nobody registered').not.toThrow();
  });

  test('routeForPage throws when nothing is open', () => {
    registerPages(bag());
    expect(() => routeForPage('/tmp/whatever/src/pages/index.astro'), 'no route is invented for a closed session').toThrow();
  });

  test('routeForPage throws for a file outside src/pages', () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    expect(() => routeForPage(path.join(dir, 'outside.astro')), 'a file outside src/pages is not a page').toThrow();
  });

  test('routeForPage throws for a file outside the open project', () => {
    const dir = project();
    const other = project();
    registerPages(bag({ projectRoot: () => dir }));
    expect(() => routeForPage(path.join(other, 'src', 'pages', 'index.astro')), 'a file outside the open project is refused').toThrow();
  });

  test('a <style> text change notifies the renderer after the Astro nudge', () => {
    vi.useFakeTimers();
    const sent: Array<{ channel: string; payload?: unknown }> = [];
    const dir = project();
    registerPages(
      bag({
        send: (channel, payload) => sent.push({ channel, payload }),
        projectRoot: () => dir,
      })
    );
    const file = path.join(dir, 'src', 'pages', 'index.astro');
    fs.writeFileSync(
      file,
      '<div class="bar"></div>\n<style>\n.bar { background: white; }\n</style>\n'
    );
    writePageText(
      file,
      '<div class="bar"></div>\n<style>\n.bar { background: red; }\n</style>\n'
    );
    expect(sent.some((s) => s.channel === 'page:maybe-changed' && payloadStyles(s.payload))).toBe(
      false
    );
    vi.advanceTimersByTime(150);
    expect(
      sent.some((s) => s.channel === 'page:maybe-changed' && payloadStyles(s.payload) === true),
      ['style change is announced after the 150ms Astro nudge', JSON.stringify(sent)].join('\n    ')
    ).toBe(true);
    vi.useRealTimers();
  });

  test('a style-block edit writes the page once, and the reload timer does not write again', () => {
    vi.useFakeTimers();
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const file = path.join(dir, 'src', 'pages', 'index.astro');
    const next = '<div class="bar"></div>\n<style>\n.bar { background: red; }\n</style>\n';
    fs.writeFileSync(file, '<div class="bar"></div>\n<style>\n.bar { background: white; }\n</style>\n');
    const writes = vi.spyOn(requireProjectFs().projectFs, 'write');
    const saved = writePageText(file, next);
    expect(saved.ok).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe(next);
    const during = writes.mock.calls.length;
    expect(during).toBe(1);
    vi.advanceTimersByTime(150);
    expect(writes.mock.calls.length).toBe(during);
    expect(fs.readFileSync(file, 'utf8')).toBe(next);
    writes.mockRestore();
    vi.useRealTimers();
  });

  test('a page save against a stale digest conflicts and leaves the file bytes unchanged', async () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const file = path.join(dir, 'src', 'pages', 'index.astro');
    const onDisk = '<div class="bar"></div>\n<style>\n.bar { background: white; }\n</style>\n';
    fs.writeFileSync(file, '<div></div>\n');
    const read = invokeHandlers['page:read'];
    if (read === undefined) throw new Error('page:read is not registered');
    const loaded: unknown = await read(null, file);
    if (typeof loaded !== 'object' || loaded === null || !('digest' in loaded) || typeof loaded.digest !== 'string') {
      throw new Error('expected a digest');
    }
    fs.writeFileSync(file, onDisk);
    const saved = writePageText(file, '<div class="bar"></div>\n<style>\n.bar { background: red; }\n</style>\n', loaded.digest);
    expect(saved.ok).toBe(false);
    expect(fs.readFileSync(file, 'utf8')).toBe(onDisk);
  });

  test('page:writeRaw leaves a file outside the project untouched', async () => {
    const dir = project();
    const other = project();
    registerPages(bag({ projectRoot: () => dir }));
    const outside = path.join(other, 'src', 'pages', 'index.astro');
    const before = fs.readFileSync(outside, 'utf8');
    const writeRaw = invokeHandlers['page:writeRaw'];
    if (writeRaw === undefined) throw new Error('page:writeRaw is not registered');
    await expect(writeRaw(null, { pagePath: outside, source: 'nope\n', baseDigest: null })).rejects.toThrow();
    expect(fs.readFileSync(outside, 'utf8')).toBe(before);
  });

  test('page:writeRaw rejects a payload whose source is not a string and leaves the file untouched', async () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const pagePath = path.join(dir, 'src', 'pages', 'index.astro');
    const before = fs.readFileSync(pagePath, 'utf8');
    const writeRaw = invokeHandlers['page:writeRaw'];
    if (writeRaw === undefined) throw new Error('page:writeRaw is not registered');
    await expect(writeRaw(null, { pagePath, source: 42, baseDigest: null })).rejects.toThrow(
      'page:writeRaw: source must be a string',
    );
    expect(fs.readFileSync(pagePath, 'utf8')).toBe(before);
  });

  test('page:importPathFor answers relative to the page, and from src/ when the target is under it', async () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const importPathFor = invokeHandlers['page:importPathFor'];
    if (importPathFor === undefined) throw new Error('page:importPathFor is not registered');
    const pagePath = path.join(dir, 'src', 'pages', 'blog', 'post.astro');
    const targetPath = path.join(dir, 'src', 'assets', 'hero.png');
    expect(await importPathFor(null, { pagePath, targetPath, projectPath: dir })).toEqual({
      relative: '../../assets/hero.png',
      srcRelative: 'assets/hero.png',
    });
    expect(await importPathFor(null, { pagePath, targetPath: path.join(dir, 'public', 'a.png') })).toEqual({
      relative: '../../../public/a.png',
      srcRelative: null,
    });
  });

  test('page:rebaseImport rewrites a relative specifier for the other page and hands anything else back', async () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const rebaseImport = invokeHandlers['page:rebaseImport'];
    if (rebaseImport === undefined) throw new Error('page:rebaseImport is not registered');
    const fromPagePath = path.join(dir, 'src', 'pages', 'index.astro');
    const toPagePath = path.join(dir, 'src', 'pages', 'blog', 'post.astro');
    expect(await rebaseImport(null, { fromPagePath, toPagePath, spec: '../assets/hero.png' })).toEqual({ path: '../../assets/hero.png' });
    expect(await rebaseImport(null, { fromPagePath, toPagePath, spec: '@/components/Card.astro' })).toEqual({ path: '@/components/Card.astro' });
    expect(await rebaseImport(null, { toPagePath, spec: './Card.astro' }), 'no source page leaves the specifier alone').toEqual({ path: './Card.astro' });
    expect(await rebaseImport(null, {}), 'a missing spec is the empty specifier').toEqual({ path: '' });
  });

  test('page:importPathFor, page:rebaseImport and page:dynamicPaths reject a missing payload', async () => {
    registerPages(bag({ projectRoot: () => project() }));
    for (const channel of ['page:importPathFor', 'page:rebaseImport', 'page:dynamicPaths']) {
      const handler = invokeHandlers[channel];
      if (handler === undefined) throw new Error(`${channel} is not registered`);
      await expect(handler(null, undefined)).rejects.toThrow(`${channel}: payload must be an object`);
    }
  });

  test('page:dynamicPaths is empty for a static page and refuses a page outside the project', async () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const dynamicPaths = invokeHandlers['page:dynamicPaths'];
    if (dynamicPaths === undefined) throw new Error('page:dynamicPaths is not registered');
    const pagePath = path.join(dir, 'src', 'pages', 'index.astro');
    expect(await dynamicPaths(null, { pagePath, devUrl: 'http://localhost:4321' })).toEqual({ entries: [] });
    await expect(dynamicPaths(null, { pagePath: path.join(project(), 'src', 'pages', 'index.astro') })).rejects.toThrow(
      'Refusing to touch a file outside the open project.',
    );
  });

  test('an HTML-only write does not announce a style change', () => {
    vi.useFakeTimers();
    const sent: Array<{ channel: string; payload?: unknown }> = [];
    const dir = project();
    registerPages(
      bag({
        send: (channel, payload) => sent.push({ channel, payload }),
        projectRoot: () => dir,
      })
    );
    const file = path.join(dir, 'src', 'pages', 'index.astro');
    fs.writeFileSync(
      file,
      '<div class="bar">a</div>\n<style>\n.bar { color: blue; }\n</style>\n'
    );
    writePageText(
      file,
      '<div class="bar">b</div>\n<style>\n.bar { color: blue; }\n</style>\n'
    );
    vi.advanceTimersByTime(150);
    expect(
      sent.some((s) => payloadStyles(s.payload)),
      ['HTML-only persist must not reload canvas styles', JSON.stringify(sent)].join('\n    ')
    ).toBe(false);
    vi.useRealTimers();
  });

  test('page:rename rewrites a static href and an import, and a conflict writes nothing', async () => {
    const dir = project();
    const about = path.join(dir, 'src', 'pages', 'about.astro');
    const team = path.join(dir, 'src', 'pages', 'team.astro');
    const nav = path.join(dir, 'src', 'layouts', 'Nav.astro');
    fs.mkdirSync(path.dirname(nav), { recursive: true });
    fs.writeFileSync(about, '<a href="/about">About</a>\n');
    const navBefore = [
      '---',
      "import About from '../pages/about';",
      '---',
      '<a href="/about">About</a>',
      '<a href="/about/">About</a>',
      '<a href="/about-us">Us</a>',
      '',
    ].join('\n');
    fs.writeFileSync(nav, navBefore);
    registerPages(bag({ projectRoot: () => dir }));

    const renamed: unknown = await invoke('page:rename', { from: about, to: 'team.astro' });
    expect(renamed).toMatchObject({ ok: true, value: { renamedFile: team } });
    expect(fs.existsSync(about), 'the old page file is gone').toBe(false);
    expect(fs.readFileSync(team, 'utf8')).toBe('<a href="/team">About</a>\n');
    const navAfter = fs.readFileSync(nav, 'utf8');
    expect(navAfter).toContain("from '../pages/team'");
    expect(navAfter).toContain('href="/team"');
    expect(navAfter).not.toMatch(/href="\/about"/);
    expect(navAfter).not.toMatch(/href="\/about\/"/);
    expect(navAfter).toContain('href="/about-us"');
    if (typeof renamed !== 'object' || renamed === null || !('value' in renamed)) throw new Error('expected a rename result');
    const value = renamed.value;
    if (typeof value !== 'object' || value === null || !('updatedFiles' in value) || !Array.isArray(value.updatedFiles)) {
      throw new Error('expected updatedFiles');
    }
    expect(value.updatedFiles).toContain(nav);
    expect(value.updatedFiles).toContain(team);

    fs.writeFileSync(about, '<a href="/about">About</a>\n');
    const teamBefore = fs.readFileSync(team, 'utf8');
    const conflict: unknown = await invoke('page:rename', { from: about, to: 'team.astro' });
    expect(conflict).toMatchObject({
      ok: false,
      error: { code: 'CONFLICT', existing: team, message: 'name already in use' },
    });
    expect(fs.readFileSync(about, 'utf8')).toBe('<a href="/about">About</a>\n');
    expect(fs.readFileSync(team, 'utf8')).toBe(teamBefore);
    expect(fs.readFileSync(nav, 'utf8')).toBe(navAfter);
  });

  test('page:getOrder is empty when pages.json is missing or unreadable, and page:reorder reads back', async () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    const missing: unknown = await invoke('page:getOrder', {});
    expect(missing).toEqual({ order: [] });

    fs.mkdirSync(path.join(dir, '.atom-crafter'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.atom-crafter', 'pages.json'), '{');
    const broken: unknown = await invoke('page:getOrder', {});
    expect(broken).toEqual({ order: [] });

    const written: unknown = await invoke('page:reorder', {
      order: ['team.astro', 'about.astro', 3],
    });
    expect(written).toEqual({ order: ['team.astro', 'about.astro'] });
    const again: unknown = await invoke('page:getOrder', {});
    expect(again).toEqual({ order: ['team.astro', 'about.astro'] });
  });

  test('routeForPage formats index and nested routes', () => {
    const dir = project();
    registerPages(bag({ projectRoot: () => dir }));
    expect(routeForPage(path.join(dir, 'src', 'pages', 'index.astro'))).toBe('/');
    expect(routeForPage(path.join(dir, 'src', 'pages', 'blog', 'index.astro'))).toBe('/blog');
    expect(routeForPage(path.join(dir, 'src', 'pages', 'blog', 'post.astro'))).toBe('/blog/post');
  });

  test('the host registers it, and Pages stays off Dev, selection and injected routes', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    const pagesSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'electron-main', 'parse', 'pages.ts'), 'utf8');
    expect(
      /registerPages\(\{ send, projectRoot, getWindow \}\)/.test(main),
      ['the host registers Pages at ready with the full bag', 'Pages is still inlined in the host'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      /cleanupPages\(\)/.test(main),
      ['and tears nudge timers down through cleanupAll', 'the host still cancels nudges itself'].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      !/ipcMain\.handle\('project:injectedRoutes'/.test(pagesSrc) && !/ipcMain\.handle\('selection:copy'/.test(pagesSrc),
      ['Pages does not bind project:injectedRoutes or selection:copy', pagesSrc.slice(0, 200)].filter((x) => x != null && x !== '').join('\n    ')
    ).toBe(true);
    expect(
      !/injectedRoutes\(/.test(pagesSrc),
      'Pages does not call Dev injectedRoutes()'
    ).toBe(true);
    expect(
      !/ipcMain\.handle\('component:create'/.test(pagesSrc) && !/ipcMain\.handle\('component:usage'/.test(pagesSrc),
      'component:create and component:usage stay off Pages'
    ).toBe(true);
    expect(!/openProjectRoot\s*=/.test(pagesSrc), 'Pages never writes identity').toBe(true);
    expect(!/BrowserWindow/.test(pagesSrc), 'Pages does not construct a window').toBe(true);
    expect(pagesSrc).not.toContain('rewriteIdentical');
    expect(
      /export function cleanupPages\(\)(?::\s*void)? \{\n  for \(const cancel of styleReloads\.values\(\)\) cancel\(\);\n  styleReloads\.clear\(\);\n\}/.test(pagesSrc),
      'cleanupPages cancels style reloads and does not write',
    ).toBe(true);
  });
});
