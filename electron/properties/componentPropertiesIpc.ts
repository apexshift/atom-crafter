// IPC handlers for ComponentPropertiesPanel read/edit.
// File I/O and optimistic-lock conflict checks live here; parsing/editing
// stay in the pure modules.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { ipcMain } from 'electron';
import {
  MAX_PROP_NAME_LENGTH,
  parsePropertyChange,
  type ComponentProperties,
} from '../../shared/componentProperties.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { MODULE_EXT } from '../appPaths.ts';
import { assertInProject, MAX_EDITABLE_BYTES } from '../project/assertInProject.ts';
import { editPropertyDefinition } from './propertyDefinitions.ts';
import { readComponentProperties } from './readComponentProperties.ts';
import { readPropertyConsumers } from './propertyConsumers.ts';
import {
  diffOptionRenames,
  renameComponentOptionValues,
  renameComponentReferences,
  type PropertyRename,
} from './propertyRename.ts';

const requireFromHere = createRequire(__filename);
function isWatchModule(value: unknown): value is { markSelfWrite: (p: string) => void } {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof Reflect.get(value, 'markSelfWrite') === 'function'
  );
}
function stampSelfWrite(filePath: string): void {
  const mod = requireFromHere(`../project/watch${MODULE_EXT}`);
  if (!isWatchModule(mod)) {
    throw new Error('watch.ts is missing markSelfWrite');
  }
  mod.markSelfWrite(filePath);
}
type ProjectRoot = () => string | null;

interface RegisterDeps {
  projectRoot: ProjectRoot;
}
function requireRoot(projectRoot: ProjectRoot): string {
  const root = projectRoot();
  if (!root) throw new Error('Open a project first.');
  return root;
}

function resolveComponentFile(projectPath: string, file: string): string {
  const abs = path.isAbsolute(file) ? path.resolve(file) : path.resolve(projectPath, file);
  return assertInProject(abs, projectPath);
}

function readFileSource(abs: string): string {
  const stat = fs.statSync(abs);
  if (stat.size > MAX_EDITABLE_BYTES) {
    throw new Error('This component file is too large to edit as text.');
  }
  return fs.readFileSync(abs, 'utf8');
}

/** Commits every write via a same-directory temp file + rename, so a
 *  mid-batch failure (permissions, disk full) never leaves a target file
 *  holding a half-written rename — the write that lands is always whole.
 *  Not a cross-file transaction (a crash between renames can still leave
 *  some files done and others not), but each individual file either keeps
 *  its old content or gets its full new content, never something in between.
 *  The rename replaces the target's inode with the temp file's, so the temp
 *  file is chmod'd to match the original before that swap — otherwise every
 *  write through here would quietly reset the file's mode to the process
 *  umask default instead of preserving whatever it was. */
function writeAllOrNothing(writes: Map<string, string>): void {
  const staged: { target: string; temp: string }[] = [];
  try {
    for (const [target, content] of writes) {
      stampSelfWrite(target);
      const temp = path.join(path.dirname(target), `.${path.basename(target)}.${crypto.randomUUID()}.tmp`);
      fs.writeFileSync(temp, content, 'utf8');
      try {
        fs.chmodSync(temp, fs.statSync(target).mode);
      } catch {
        // best-effort — an unreadable mode isn't worth failing the write over
      }
      staged.push({ target, temp });
    }
    for (const { target, temp } of staged) {
      fs.renameSync(temp, target);
    }
  } finally {
    for (const { temp } of staged) {
      try {
        if (fs.existsSync(temp)) fs.unlinkSync(temp);
      } catch {
        // best-effort cleanup only
      }
    }
  }
}

export function loadComponentProperties(
  projectPath: string,
  file: string
): ComponentProperties {
  const abs = resolveComponentFile(projectPath, file);
  return readComponentProperties(readFileSource(abs));
}

export function updateComponentProperties(
  projectPath: string,
  file: string,
  source: string,
  changeRaw: unknown
): Result<ComponentProperties> {
  const abs = resolveComponentFile(projectPath, file);
  const onDisk = readFileSource(abs);
  if (onDisk !== source) {
    return err({
      code: 'conflict',
      message: 'This component changed on disk. Reload before saving.',
    });
  }

  // Invalid payloads throw PropertyParseError (boundary bug); expected edit
  // failures stay on the Result channel.
  const change = parsePropertyChange(changeRaw);
  const before = change.kind === 'options' ? readComponentProperties(onDisk).props.find((p) => p.name === change.name) : undefined;

  const edited = editPropertyDefinition(onDisk, change);
  if (!edited.ok) return edited;

  const writes = new Map<string, string>([[abs, edited.value]]);

  // A literal-union option value renamed (not just added/removed/reordered)
  // — the panel's own edit only rewrote the type; every call site still
  // passes the old string. All of this prop's renames are applied to each
  // consumer in one pass (see renameComponentOptionValues) — applying them
  // one rename at a time would let one rename's output feed the next one's
  // input, corrupting a rotation like 'a'|'b'|'c' → 'b'|'c'|'a'.
  if (change.kind === 'options' && before) {
    const renames = diffOptionRenames(before.type, change.options);
    if (renames.length) {
      const consumers = readPropertyConsumers({ projectPath, file: abs });
      if (!consumers.ok) return consumers;
      for (const consumer of consumers.value) {
        const current = writes.get(consumer.file) ?? consumer.source;
        const result = renameComponentOptionValues(current, consumer.names, change.name, renames);
        if (!result.ok) return result;
        if (result.value !== current) writes.set(consumer.file, result.value);
      }
    }
  }

  writeAllOrNothing(writes);
  return ok(readComponentProperties(writes.get(abs)!));
}

function isValidRename(raw: unknown): raw is PropertyRename {
  if (typeof raw !== 'object' || raw === null) return false;
  // eslint-disable-next-line local/no-unvalidated-assertion
  const { from, to } = raw as Record<string, unknown>;
  return typeof from === 'string' && from.trim().length > 0 && typeof to === 'string' && to.trim().length > 0;
}

/** Renames a prop everywhere in the project: the definition file's `Props`
 *  member, its `Astro.props`/`Props[...]` accesses, and every consumer's
 *  call-site attribute — or refuses the whole operation (writing nothing)
 *  when any one of those can't be rewritten safely. */
export function renameComponentProperty(
  projectPath: string,
  file: string,
  source: string,
  renameRaw: unknown
): Result<ComponentProperties> {
  if (!isValidRename(renameRaw)) {
    return err({ code: 'rename', message: 'A rename needs a from and a to name.' });
  }
  const rename = renameRaw;
  if (rename.from === rename.to) {
    return err({ code: 'rename', message: 'The new name must be different.' });
  }
  if (!/^[A-Za-z_$][\w$]*$/.test(rename.to) || rename.to.length > MAX_PROP_NAME_LENGTH) {
    return err({ code: 'rename', message: 'Enter a valid property name.' });
  }

  const abs = resolveComponentFile(projectPath, file);
  const onDisk = readFileSource(abs);
  if (onDisk !== source) {
    return err({
      code: 'conflict',
      message: 'This component changed on disk. Reload before saving.',
    });
  }

  const existing = readComponentProperties(onDisk);
  if (existing.props.some((p) => p.name === rename.to)) {
    return err({ code: 'collision', message: `"${rename.to}" is already a prop on this component.` });
  }

  const consumers = readPropertyConsumers({ projectPath, file: abs });
  if (!consumers.ok) return consumers;

  const ownerEdit = renameComponentReferences(onDisk, [], rename, true);
  if (!ownerEdit.ok) return ownerEdit;

  const writes = new Map<string, string>([[abs, ownerEdit.value]]);
  for (const consumer of consumers.value) {
    const edited = renameComponentReferences(consumer.source, consumer.names, rename, false);
    if (!edited.ok) return edited;
    if (edited.value !== consumer.source) writes.set(consumer.file, edited.value);
  }

  writeAllOrNothing(writes);
  return ok(readComponentProperties(writes.get(abs)!));
}

/** Registers `component:properties`, `component:editProperties`, and
 *  `component:renameProperty`. */
export function registerComponentProperties({ projectRoot }: RegisterDeps): void {
  ipcMain.handle('component:properties', async (_e, { projectPath, file }) => {
    const root = requireRoot(projectRoot);
    const base = typeof projectPath === 'string' && projectPath ? projectPath : root;
    return loadComponentProperties(base, file);
  });

  ipcMain.handle('component:editProperties', async (_e, { projectPath, file, source, change }) => {
    const root = requireRoot(projectRoot);
    const base = typeof projectPath === 'string' && projectPath ? projectPath : root;
    return updateComponentProperties(base, file, source, change);
  });

  ipcMain.handle('component:renameProperty', async (_e, { projectPath, file, source, rename }) => {
    const root = requireRoot(projectRoot);
    const base = typeof projectPath === 'string' && projectPath ? projectPath : root;
    return renameComponentProperty(base, file, source, rename);
  });
}
