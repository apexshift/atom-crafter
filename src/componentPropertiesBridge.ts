// Typed renderer-side wrappers for the two ComponentPropertiesPanel IPC calls
// that will be registered in the next ticket. Keeping the call signatures here
// means the panel and the IPC handler stay in sync through the shared types
// rather than through loose string matching.

import type { ComponentProperties, PropertyChange } from '../shared/componentProperties.ts';

/** Reads the prop declarations from the component at `file` inside `projectPath`. */
export function readComponentProperties(
  projectPath: string,
  file: string
): Promise<ComponentProperties> {
  return (window as any).avb.readComponentProperties({ projectPath, file });
}

/** Applies `change` to the component at `file`; the handler writes the result back to disk. */
export function editComponentProperties(
  projectPath: string,
  file: string,
  source: string,
  change: PropertyChange
): Promise<{ ok: true }> {
  return (window as any).avb.editComponentProperties({ projectPath, file, source, change });
}
