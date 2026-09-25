import type { CatalogueEntry } from './types.ts';

// One build-time glob finds every entry; adding an examples file beside a
// widget is enough.
const modules = import.meta.glob<{ default: CatalogueEntry }>('../**/*.examples.tsx', {
  eager: true,
});

export const entries: CatalogueEntry[] = Object.entries(modules)
  .map(([path, m]) => ({ ...m.default, category: m.default.category ?? path.split('/').slice(-2, -1)[0] }))
  .sort((a, b) => a.name.localeCompare(b.name));
