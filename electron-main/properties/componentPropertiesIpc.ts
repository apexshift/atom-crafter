// IPC handlers for ComponentPropertiesPanel read/edit.
// File I/O and optimistic-lock conflict checks live here; parsing/editing
// stay in the pure modules.

import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_PROP_NAME_LENGTH,
  type ComponentProperties,
  type PropertyChange,
} from '../../shared/componentProperties.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { writeProjectFiles } from '../documents/projectText.ts';
import { handle } from '../ipcHandle.ts';
import { assertInProject, MAX_EDITABLE_BYTES } from '../documents/inProject.ts';
import { editPropertyDefinition } from './propertyDefinitions.ts';
import { readComponentProperties } from './readComponentProperties.ts';
import {
  parseComponentPropertiesEdit,
  parseComponentPropertiesRead,
  parseComponentPropertyRename,
} from './componentPropertiesRequests.ts';
import { readPropertyConsumers } from './propertyConsumers.ts';
import {
  diffOptionRenames,
  renameComponentOptionValues,
  renameComponentReferences,
  type PropertyRename,
} from './propertyRename.ts';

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

function writeAllOrNothing(projectPath: string, writes: Map<string, string>): void {
  writeProjectFiles(projectPath, writes);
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
  change: PropertyChange
): Result<ComponentProperties> {
  const abs = resolveComponentFile(projectPath, file);
  const onDisk = readFileSource(abs);
  if (onDisk !== source) {
    return err({
      code: 'conflict',
      message: 'This component changed on disk. Reload before saving.',
    });
  }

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

  writeAllOrNothing(projectPath, writes);
  return ok(readComponentProperties(writes.get(abs)!));
}

/** Renames a prop everywhere in the project: the definition file's `Props`
 *  member, its `Astro.props`/`Props[...]` accesses, and every consumer's
 *  call-site attribute — or refuses the whole operation (writing nothing)
 *  when any one of those can't be rewritten safely. */
export function renameComponentProperty(
  projectPath: string,
  file: string,
  source: string,
  rename: PropertyRename
): Result<ComponentProperties> {
  if (!rename.from.trim() || !rename.to.trim()) {
    return err({ code: 'rename', message: 'A rename needs a from and a to name.' });
  }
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

  writeAllOrNothing(projectPath, writes);
  return ok(readComponentProperties(writes.get(abs)!));
}

/** Registers `component:properties`, `component:editProperties`, and
 *  `component:renameProperty`. */
export function registerComponentProperties({ projectRoot }: RegisterDeps): void {
  handle('component:properties', parseComponentPropertiesRead, ({ projectPath, file }) => {
    const root = requireRoot(projectRoot);
    return loadComponentProperties(projectPath ?? root, file);
  });

  handle('component:editProperties', parseComponentPropertiesEdit, ({ projectPath, file, source, change }) => {
    const root = requireRoot(projectRoot);
    return updateComponentProperties(projectPath ?? root, file, source, change);
  });

  handle('component:renameProperty', parseComponentPropertyRename, ({ projectPath, file, source, rename }) => {
    const root = requireRoot(projectRoot);
    return renameComponentProperty(projectPath ?? root, file, source, rename);
  });
}
