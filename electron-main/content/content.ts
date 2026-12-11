// Content — Astro content collections (content:*) only. JSON/JS CMS
// collections (cms:*) stay on Project on disk: this module owns the config
// child that reads src/content.config.ts and the entries it describes, not
// every collection format the editor can touch.

import { ROUTE } from '../../shared/canvasProtocol.ts';
import path from 'node:path';
import { shell } from 'electron';
import { forgetOwnWrite, noteOwnWrite, recordTreeGone } from '../documents/ownWrite.ts';
import {
  readContentConfig,
  validateEntry,
  stopAllServices,
  type ContentCollection,
  type ContentConfigManifest,
} from './contentConfig.ts';
import { listEntries, writeEntry, countEntries, coveredPaths, createEntry } from './contentEntries.ts';
import { planRename, applyRename } from './contentRefs.ts';
import { readSources } from '../wp/sourcesJson.ts';
import { handle } from '../ipcHandle.ts';
import { isFields, parseOptionalProjectPath } from '../ipcParse.ts';
import {
  parseContentConfig,
  parseContentCreateEntry,
  parseContentDeleteEntry,
  parseContentName,
  parseContentRename,
  parseContentSampleEntry,
  parseContentValidate,
  parseContentWriteEntry,
} from './contentRequests.ts';
import { restBaseToIdentifier } from '../wp/wpLoaderGenerator.ts';

type Send = (channel: string, payload?: unknown) => void;
type ProjectRoot = () => string | null;

let send: Send = () => {};
let projectRoot: ProjectRoot = () => null;

// Root the caller can trust — every handle throws rather than fake a
// welcome-screen empty shape when nothing is open.
function requireRoot(): string {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

async function collectionOf(
  root: string,
  name: string
): Promise<{ config: ContentConfigManifest; collection: ContentCollection }> {
  const config = await readContentConfig(root);
  const collection = (config.collections || []).find((c) => c.name === name);
  if (!collection) throw new Error(`${name} is not a collection in this project.`);
  return { config, collection };
}

export interface RegisterContentBag {
  send: Send;
  projectRoot: ProjectRoot;
  getWindow: unknown;
}

/**
 * Called once at app ready. Binds every content:* handle. Ignores
 * `getWindow`; uses `send` and `projectRoot()`.
 */
export function registerContent({ send: s, projectRoot: pr }: RegisterContentBag): void {
  send = s;
  projectRoot = pr;

  // What the project's content config declares: every collection, where its
  // entries live, whether they can be written at all, and the JSON Schema its
  // zod schema amounts to. Read from the config itself rather than inferred from
  // the data, so the editor enforces the same rules the build does — see
  // contentConfig.ts for how, and why it happens in a child process.
  handle('content:config', parseContentConfig, async ({ force }) => readContentConfig(requireRoot(), { force }));

  // The collections themselves, with counts, for the panel that lists them.
  handle('content:collections', parseOptionalProjectPath, async () => {
    const root = requireRoot();
    const config = await readContentConfig(root);
    if (config.missing || config.error) return { ...config, collections: [] };
    // Build a map from collection name → WP source id/restBase using sources.json.
    // The WP loader generator exports each content type as `${restBase}Loader`.
    // readSources never throws — it returns emptyFile() when the file is absent.
    const wpByName = new Map<string, { sourceId: string; restBase: string }>();
    const sources = readSources(root);
    for (const src of sources.sources) {
      if (src.enabled === false) continue;
      for (const ct of src.contentTypes) {
        wpByName.set(`${restBaseToIdentifier(ct.restBase)}Loader`, { sourceId: src.id, restBase: ct.restBase });
      }
    }
    const collections = (config.collections || []).map((collection) => {
      const wpMeta = wpByName.get(collection.name);
      return {
        name: collection.name,
        editable: collection.editable,
        loader: collection.loader,
        hasSchema: !!collection.schema,
        freeform: !!collection.freeform,
        error: collection.error || null,
        count: countEntries(root, collection),
        ...(wpMeta ? { sourceType: 'wordpress' as const, sourceId: wpMeta.sourceId, restBase: wpMeta.restBase } : {}),
      };
    });
    return {
      collections,
      covered: coveredPaths(config.collections || []),
      configPath: config.configPath,
    };
  });

  handle('content:entries', parseContentName, async ({ name }) => {
    const root = requireRoot();
    const { collection } = await collectionOf(root, name);
    return { collection, ...listEntries(root, collection) };
  });

  // A save is a list of edits against one entry, not a new copy of the file: see
  // contentEntries.ts and ../formats for what that protects.
  handle('content:writeEntry', parseContentWriteEntry, async ({ entry, edits, body }) => {
    const root = requireRoot();
    const result = writeEntry(root, entry, edits, body === undefined ? {} : { body });
    if (result.changed) send('cms:changed', {});
    return result;
  });

  handle('content:validate', parseContentValidate, async ({ collection, data }) =>
    validateEntry(requireRoot(), { collection, data })
  );

  // What renaming an entry's id would change, and then changing it. Two calls,
  // because an id is what every reference to the entry holds: the plan is shown
  // before anything is written, so a rename that would touch six other entries
  // says so first.
  handle('content:renamePlan', parseContentRename, async ({ name, from, to }) => {
    const root = requireRoot();
    const config = await readContentConfig(root);
    const plan = planRename(root, config.collections || [], { collection: name, from, to });
    return { ...plan, entry: { id: plan.entry.id, file: plan.entry.file } };
  });

  handle('content:rename', parseContentRename, async ({ name, from, to }) => {
    const root = requireRoot();
    const config = await readContentConfig(root);
    const plan = planRename(root, config.collections || [], { collection: name, from, to });
    const result = applyRename(root, plan);
    send('cms:changed', {});
    return result;
  });

  handle('content:createEntry', parseContentCreateEntry, async ({ name, format }) => {
    const root = requireRoot();
    const { collection } = await collectionOf(root, name);
    const result = createEntry(root, collection, format ? { format } : {});
    send('cms:changed', {});
    return result;
  });

  handle('content:deleteEntry', parseContentDeleteEntry, async ({ entryFile }) => {
    const root = requireRoot();
    const abs = path.resolve(root, entryFile);
    const gone = recordTreeGone(abs);
    try {
      await shell.trashItem(abs);
    } catch (error) {
      for (const target of gone) forgetOwnWrite(target);
      throw error;
    }
    noteOwnWrite();
    send('cms:changed', {});
    return { file: entryFile };
  });

  // Every entry of a collection something can point at, as id and label — what a
  // reference field offers instead of asking the user to remember ids.
  handle('content:targets', parseContentName, async ({ name }) => {
    const root = requireRoot();
    const { collection } = await collectionOf(root, name);
    const { entries } = listEntries(root, collection);
    return { targets: entries.map((e) => ({ id: e.id, title: e.title })) };
  });

  // One entry of a collection, sampled — what a picker shows beside the fields
  // of a page that lists them. Answered by the dev server because only it can
  // run the project's loaders; without one there is simply no sample.
  handle('content:sampleEntry', parseContentSampleEntry, async ({ devUrl, name, id }) => {
    requireRoot();
    if (!devUrl || !name) return { entry: null };
    try {
      const q = `c=${encodeURIComponent(name)}${id ? `&id=${encodeURIComponent(id)}` : ''}`;
      const res = await fetch(`${devUrl}${ROUTE.data}?${q}`);
      if (!res.ok) return { entry: null, error: `Dev server returned ${res.status}` };
      const sample: unknown = await res.json();
      return isFields(sample) ? sample : { entry: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { entry: null, error: message };
    }
  });
}

/**
 * Host calls as part of cleanupAll(). Kills leftover content-config children
 * (rejecting any in-flight validate) without consulting `projectRoot()` — a
 * child for a project already closed still has to die. Does not unbind IPC.
 * Idempotent.
 */
export function cleanupContent(): void {
  stopAllServices();
}
