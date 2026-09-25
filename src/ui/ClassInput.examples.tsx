import React, { useState } from 'react';
import ClassInput from './ClassInput.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const suggestions = ['gap-2', 'gap-4', 'gap-8', 'flex', 'grid', 'card'];

function Live({ initial }: { initial: string }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return <ClassInput value={value} suggestions={suggestions} onChange={setValue} />;
}

const entry: CatalogueEntry = {
  name: 'ClassInput',
  category: 'Editors',
  description: 'Token editor for class attributes: tags, filtered suggestions, and a family picker for siblings such as gap-2 / gap-4.',
  examples: [
    { label: 'Empty', render: () => <Live initial="" /> },
    { label: 'With a family', render: () => <Live initial="flex gap-4" /> },
  ],
};

export default entry;
