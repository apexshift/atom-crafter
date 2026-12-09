// consumer: IDE Monaco import links glue (#591 follow-up) — link provider + opener.
// Import specifiers (relative, root-relative, tsconfig aliases) become links in
// a private scheme; the opener hands them to whichever editor is mounted (one
// at a time), which resolves them against disk.

import type * as Monaco from 'monaco-editor';
import { findImportSpecifiers, type ImportAliases } from './importLinks.ts';

export const IMPORT_LINK_SCHEME = 'atomcrafter-import';
export const IMPORT_LINK_LANGUAGES = ['astro', 'typescript', 'javascript', 'css', 'scss', 'less'];

export type ImportLinkTarget = {
  open: (fromPath: string, specifier: string) => void;
  /** The project's tsconfig `paths`, so alias imports are linked too. */
  aliases: ImportAliases | null;
};

export type ImportLinks = {
  /** Route links to `target` and relink open editors; returns a release for unmount. */
  setTarget(target: ImportLinkTarget): () => void;
};

export function registerImportLinks(monaco: typeof Monaco): ImportLinks {
  let current: ImportLinkTarget | null = null;

  const provider: Monaco.languages.LinkProvider = {
    provideLinks(model) {
      const links = findImportSpecifiers(model.getValue(), current?.aliases).map((s) => {
        const a = model.getPositionAt(s.start);
        const b = model.getPositionAt(s.end);
        return {
          range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column),
          url: monaco.Uri.from({ scheme: IMPORT_LINK_SCHEME, path: model.uri.path, query: s.specifier }),
          tooltip: `Open ${s.specifier}`,
        };
      });
      return { links };
    },
  };
  // Re-registering fires the registry's change event, which makes every open
  // editor recompute its links — how aliases that load late get underlined.
  let registration = monaco.languages.registerLinkProvider(IMPORT_LINK_LANGUAGES, provider);
  const relink = () => {
    registration.dispose();
    registration = monaco.languages.registerLinkProvider(IMPORT_LINK_LANGUAGES, provider);
  };

  monaco.editor.registerLinkOpener({
    open(resource) {
      if (resource.scheme !== IMPORT_LINK_SCHEME) return false;
      current?.open(resource.path, resource.query);
      return true;
    },
  });

  return {
    setTarget(target) {
      current = target;
      relink();
      return () => {
        if (current === target) current = null;
      };
    },
  };
}
