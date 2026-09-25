import React, { useState } from 'react';
import StyleEditor from './StyleEditor.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

function Live({ initial, placeholder }: { initial: string; placeholder?: string }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return <StyleEditor value={value} onChange={setValue} placeholder={placeholder} />;
}

const entry: CatalogueEntry = {
  name: 'StyleEditor',
  category: 'Editors',
  description: 'Compact editor for a style attribute: a list of CSS declarations, not a stylesheet.',
  examples: [
    { label: 'Declarations', render: () => <Live initial="color: red; padding: 1rem" /> },
    { label: 'Empty with placeholder', render: () => <Live initial="" placeholder="color: red" /> },
  ],
};

export default entry;
