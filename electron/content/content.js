// Content — Astro content collections (content:*) only. JSON/JS CMS
// collections (cms:*) stay on Project on disk: this module owns the config
// child that reads src/content.config.ts and the entries it describes, not
// every collection format the editor can touch.

const { ipcMain } = require('electron');
const path = require('path');

const { readContentConfig, validateEntry, stopAllServices } = require('./contentConfig');
const { listEntries, writeEntry, countEntries, coveredPaths } = require('./contentEntries');
const { planRename, applyRename } = require('./contentRefs');
const { markSelfWrite } = require('../watch');

/** @type {(channel: string, payload?: unknown) => void} */
let send = () => {};
/** @type {() => string | null} */
let projectRoot = () => null;

// Root the caller can trust — every handle throws rather than fake a
// welcome-screen empty shape when nothing is open.
function requireRoot() {
  const root = projectRoot();
  if (!root) throw new Error('No project is open.');
  return root;
}

async function collectionOf(root, name) {
  const config = await readContentConfig(root);
  const collection = (config.collections || []).find((c) => c.name === name);
  if (!collection) throw new Error(`${name} is not a collection in this project.`);
  return { config, collection };
}

/**
 * Called once at app ready. Binds every content:* handle. Ignores
 * `getWindow`; uses `send` and `projectRoot()`.
 *
 * @param {{ send: Function, projectRoot: () => string|null, getWindow: Function }} bag
 */
function registerContent({ send: s, projectRoot: pr, getWindow: _getWindow }) {
  send = s;
  projectRoot = pr;

  // What the project's content config declares: every collection, where its
  // entries live, whether they can be written at all, and the JSON Schema its
  // zod schema amounts to. Read from the config itself rather than inferred from
  // the data, so the editor enforces the same rules the build does — see
  // contentConfig.js for how, and why it happens in a child process.
  ipcMain.handle('content:config', async (_e, { force } = {}) =>
    readContentConfig(requireRoot(), { force: !!force })
  );

  // The collections themselves, with counts, for the panel that lists them.
  ipcMain.handle('content:collections', async () => {
    const root = requireRoot();
    const config = await readContentConfig(root);
    if (config.missing || config.error) return { ...config, collections: [] };
    const collections = (config.collections || []).map((collection) => ({
      name: collection.name,
      editable: collection.editable,
      loader: collection.loader,
      hasSchema: !!collection.schema,
      freeform: !!collection.freeform,
      error: collection.error || null,
      count: countEntries(root, collection),
    }));
    return { collections, covered: coveredPaths(config.collections || []), configPath: config.configPath };
  });

  ipcMain.handle('content:entries', async (_e, { name }) => {
    const root = requireRoot();
    const { collection } = await collectionOf(root, name);
    return { collection, ...listEntries(root, collection) };
  });

  // A save is a list of edits against one entry, not a new copy of the file: see
  // contentEntries.js and ../formats for what that protects.
  ipcMain.handle('content:writeEntry', async (_e, { entry, edits, body }) => {
    const root = requireRoot();
    const abs = path.resolve(root, entry.file);
    markSelfWrite(abs);
    const result = writeEntry(root, entry, edits || [], { body });
    if (result.changed) send('cms:changed', {});
    return result;
  });

  ipcMain.handle('content:validate', async (_e, { collection, data }) =>
    validateEntry(requireRoot(), { collection, data })
  );

  // What renaming an entry's id would change, and then changing it. Two calls,
  // because an id is what every reference to the entry holds: the plan is shown
  // before anything is written, so a rename that would touch six other entries
  // says so first.
  ipcMain.handle('content:renamePlan', async (_e, { name, from, to }) => {
    const root = requireRoot();
    const config = await readContentConfig(root);
    const plan = planRename(root, config.collections || [], { collection: name, from, to });
    // The entry data itself is big and the renderer only needs the shape of the
    // change.
    return { ...plan, entry: { id: plan.entry.id, file: plan.entry.file } };
  });

  ipcMain.handle('content:rename', async (_e, { name, from, to }) => {
    const root = requireRoot();
    const config = await readContentConfig(root);
    const plan = planRename(root, config.collections || [], { collection: name, from, to });
    const result = applyRename(root, plan);
    for (const file of result.files) markSelfWrite(path.resolve(root, file));
    send('cms:changed', {});
    return result;
  });

  // Every entry of a collection something can point at, as id and label — what a
  // reference field offers instead of asking the user to remember ids.
  ipcMain.handle('content:targets', async (_e, { name }) => {
    const root = requireRoot();
    const { collection } = await collectionOf(root, name);
    const { entries } = listEntries(root, collection);
    return { targets: entries.map((e) => ({ id: e.id, title: e.title })) };
  });

  // One entry of a collection, sampled — what a picker shows beside the fields
  // of a page that lists them. Answered by the dev server because only it can
  // run the project's loaders; without one there is simply no sample.
  ipcMain.handle('content:sampleEntry', async (_e, { devUrl, name, id }) => {
    requireRoot();
    if (!devUrl || !name) return { entry: null };
    try {
      const q = `c=${encodeURIComponent(name)}${id ? `&id=${encodeURIComponent(id)}` : ''}`;
      const res = await fetch(`${devUrl}/__avb/data?${q}`);
      if (!res.ok) return { entry: null, error: `Dev server returned ${res.status}` };
      return await res.json();
    } catch (err) {
      return { entry: null, error: String(err?.message || err) };
    }
  });
}

/**
 * Host calls as part of cleanupAll(). Kills leftover content-config children
 * (rejecting any in-flight validate) without consulting `projectRoot()` — a
 * child for a project already closed still has to die. Does not unbind IPC.
 * Idempotent.
 */
function cleanupContent() {
  stopAllServices();
}

module.exports = { registerContent, cleanupContent };
