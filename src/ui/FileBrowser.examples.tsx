import React, { useState } from 'react';
import FileBrowser from './FileBrowser.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const files = [
  { path: 'src/pages/index.astro', status: 'M' },
  { path: 'src/pages/about.astro', status: 'A' },
  { path: 'src/components/Card.astro' },
  { path: 'public/logo.svg', status: 'D' },
];

function Selectable(): React.JSX.Element {
  const [selected, setSelected] = useState<string[]>(['src/pages/index.astro']);
  return <FileBrowser files={files} selectable selected={selected} onSelect={setSelected} />;
}

const entry: CatalogueEntry = {
  name: 'FileBrowser',
  category: 'Layout',
  description: 'A project file tree with fuzzy search and optional checkbox selection.',
  examples: [
    { label: 'Browse', render: () => <FileBrowser files={files} /> },
    { label: 'Selectable', render: () => <Selectable /> },
    { label: 'Empty', render: () => <FileBrowser files={[]} emptyMessage="Nothing changed." /> },
  ],
};

export default entry;
