// Edit-target chrome for the code dock (#105).
// Shown above the accordion when Frontmatter binds to a drilled-in component
// or layout file rather than the host page.

export type EditTargetInput = {
  kind: string;
  name: string;
  path: string | null | undefined;
  projectPath: string | null | undefined;
};

export type EditTargetChrome = {
  kind: string;
  name: string;
  path: string;
};

function relativePath(filePath: string, projectPath: string | null | undefined): string {
  if (projectPath) {
    const prefix = projectPath.endsWith('/') ? projectPath : `${projectPath}/`;
    if (filePath.startsWith(prefix)) return filePath.slice(prefix.length);
  }
  const slash = filePath.lastIndexOf('/');
  return slash >= 0 ? filePath.slice(slash + 1) : filePath;
}

/**
 * Chrome for the active edit target, or null when editing a page / route
 * (no drill-in banner — Frontmatter already follows that page).
 */
export function editTargetChrome(
  target: EditTargetInput | null | undefined
): EditTargetChrome | null {
  if (!target || !target.path) return null;
  // Drill-in and layout files are opened as kind: 'component' (see openComponent).
  if (target.kind !== 'component') return null;
  return {
    kind: target.kind,
    name: target.name,
    path: relativePath(target.path, target.projectPath),
  };
}
