// IPC handlers for ComponentPropertiesPanel read/edit.
// File I/O and optimistic-lock conflict checks live here; parsing/editing
// stay in the pure modules.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ipcMain } from 'electron';
import {
  parsePropertyChange,
  type ComponentProperties,
} from '../shared/componentProperties.ts';
import { err, ok, type Result } from '../shared/result.ts';
import { assertInProject, MAX_EDITABLE_BYTES } from './assertInProject.js';
import { editPropertyDefinition } from './propertyDefinitions.ts';
import { readComponentProperties } from './readComponentProperties.ts';

const requireFromHere = createRequire(__filename);
function stampSelfWrite(filePath: string): void {
  const { markSelfWrite } = requireFromHere('./watch.js') as {
    markSelfWrite: (p: string) => void;
  };
  markSelfWrite(filePath);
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
  const edited = editPropertyDefinition(onDisk, change);
  if (!edited.ok) return edited;
  stampSelfWrite(abs);
  fs.writeFileSync(abs, edited.value, 'utf8');
  return ok(readComponentProperties(edited.value));
}

/** Registers `component:properties` and `component:editProperties`. */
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
}
