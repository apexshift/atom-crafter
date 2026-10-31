// consumer: IDE Monaco astro diagnostics (#605) — shadow TS model for frontmatter analysis.
// The TS worker cannot analyse `.astro` models; we extract the frontmatter, mirror it
// into a synthetic `.ts` model, and remap resulting markers back to real line numbers.

import type * as Monaco from 'monaco-editor';

const OWNER = 'astro-frontmatter';

// Opening fence occupies real line 1; frontmatter starts at real line 2.
const FRONTMATTER_LINE_OFFSET = 1;

function djb2(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
  return (h >>> 0).toString(16);
}

/** Deterministic shadow URI for a real astro model path — uses a hash to avoid collisions. */
export function shadowUriFor(monaco: typeof Monaco, realPath: string): Monaco.Uri {
  return monaco.Uri.parse(`file:///shadow/${djb2(realPath)}.ts`);
}

/** Frontmatter content extracted from an Astro source, or null if no valid fences. */
export function extractFrontmatter(source: string): string | null {
  const lines = source.split('\n');
  if (lines[0]?.trim() !== '---') return null;
  const closeIdx = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (closeIdx < 0) return null;
  return lines.slice(1, closeIdx).join('\n');
}

/**
 * Attach frontmatter diagnostics to an Astro model.
 * Creates a shadow TypeScript model, keeps it in sync with the frontmatter, and
 * remaps markers from shadow space back to real file line numbers.
 * Dispose the returned disposable when the model is no longer active.
 */
export function attachAstroMarkers(
  monaco: typeof Monaco,
  model: Monaco.editor.ITextModel,
): Monaco.IDisposable {
  const shadowUri = shadowUriFor(monaco, model.uri.path);

  // Dispose any stale shadow model at this URI (re-open of same path).
  monaco.editor.getModel(shadowUri)?.dispose();

  const shadowModel = monaco.editor.createModel(
    extractFrontmatter(model.getValue()) ?? '',
    'typescript',
    shadowUri,
  );

  function syncFrontmatter(): void {
    const next = extractFrontmatter(model.getValue()) ?? '';
    if (shadowModel.getValue() !== next) {
      // Clear stale markers immediately so the panel doesn't show outdated errors
      // while waiting for the TS worker to re-analyse the updated shadow model.
      monaco.editor.setModelMarkers(model, OWNER, []);
      shadowModel.setValue(next);
    }
  }

  function remapMarkers(): void {
    const shadowMarkers = monaco.editor.getModelMarkers({ resource: shadowUri });
    const remapped = shadowMarkers.map((m) => ({
      ...m,
      startLineNumber: m.startLineNumber + FRONTMATTER_LINE_OFFSET,
      endLineNumber: m.endLineNumber + FRONTMATTER_LINE_OFFSET,
    }));
    monaco.editor.setModelMarkers(model, OWNER, remapped);
  }

  const subContent = model.onDidChangeContent(syncFrontmatter);

  const subMarkers = monaco.editor.onDidChangeMarkers((uris) => {
    if (uris.some((u) => u.toString() === shadowUri.toString())) remapMarkers();
  });

  return {
    dispose() {
      subContent.dispose();
      subMarkers.dispose();
      monaco.editor.setModelMarkers(model, OWNER, []);
      shadowModel.dispose();
    },
  };
}
