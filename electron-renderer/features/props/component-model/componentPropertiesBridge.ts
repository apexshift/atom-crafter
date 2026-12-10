// Typed renderer-side wrappers for the ComponentPropertiesPanel IPC calls.

import type { ComponentProperties, PropertyChange } from '../../../../shared/componentProperties.ts';
import { ipc } from '../../../platform/ipc.ts';
import type { Result } from '../../../../shared/result.ts';

/** Reads the prop declarations from the component at `file` inside `projectPath`. */
export function readComponentProperties(
  projectPath: string,
  file: string
): Promise<ComponentProperties> {
  return ipc.component.readProperties({ projectPath, file });
}

/**
 * Applies `change` to the component at `file`. The handler writes the result
 * back to disk and returns the refreshed properties, or a typed error
 * (`conflict`, `in-use`, `syntax`, …).
 */
export function editComponentProperties(
  projectPath: string,
  file: string,
  source: string,
  change: PropertyChange
): Promise<Result<ComponentProperties>> {
  return ipc.component.editProperties({ projectPath, file, source, change });
}

/**
 * Renames a prop everywhere in the project: the definition file's `Props`
 * member and its own `Astro.props`/`Props[...]` accesses, plus every
 * consumer's call-site attribute. Refuses (writing nothing) when any
 * consumer can't be safely rewritten — a dynamic spread, a re-export, a
 * name collision, or a file type this can't parse.
 */
export function renameComponentProperty(
  projectPath: string,
  file: string,
  source: string,
  rename: { from: string; to: string }
): Promise<Result<ComponentProperties>> {
  return ipc.component.renameProperty({ projectPath, file, source, rename });
}
