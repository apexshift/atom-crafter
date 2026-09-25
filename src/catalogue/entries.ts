import type { CatalogueEntry } from './types.ts';

// One build-time glob finds every entry; adding an examples file beside a
// widget is enough.
const modules = import.meta.glob<{ default: CatalogueEntry }>('../**/*.examples.tsx', {
  eager: true,
});

export const entries: CatalogueEntry[] = Object.values(modules)
  .map((m) => m.default)
  .sort((a, b) => a.name.localeCompare(b.name));
