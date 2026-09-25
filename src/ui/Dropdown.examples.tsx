import React, { useState } from 'react';
import Dropdown from './Dropdown.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const options = [
  { value: 'a', label: 'Alpha', hint: 'first' },
  { value: 'b', label: 'Bravo' },
  { value: 'c', label: 'Charlie', dim: true },
];

function Live({ initial, ...rest }: { initial: string; placeholder?: string; searchable?: boolean; livePreview?: boolean }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return <Dropdown value={value} options={options} onChange={setValue} {...rest} />;
}

const entry: CatalogueEntry = {
  name: 'Dropdown',
  category: 'Popups',
  description: 'The app\'s replacement for a native select, with live preview while arrowing through options.',
  examples: [
    { label: 'Selected', render: () => <Live initial="b" /> },
    { label: 'Placeholder', render: () => <Live initial="" placeholder="Choose one" /> },
    { label: 'Searchable', render: () => <Live initial="a" searchable /> },
    { label: 'No live preview', render: () => <Live initial="a" livePreview={false} /> },
  ],
};

export default entry;
