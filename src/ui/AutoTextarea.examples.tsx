import React, { useState } from 'react';
import AutoTextarea from './AutoTextarea.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

function Live({ initial, minRows }: { initial: string; minRows?: number }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return <AutoTextarea value={value} minRows={minRows} onChange={(e) => setValue(e.target.value)} />;
}

const entry: CatalogueEntry = {
  name: 'AutoTextarea',
  category: 'Layout',
  description: 'A textarea that grows and shrinks to fit what is typed in it.',
  examples: [
    { label: 'Empty', render: () => <Live initial="" /> },
    { label: 'Several lines', render: () => <Live initial={'One\nTwo\nThree\nFour'} /> },
    { label: 'Taller minimum', render: () => <Live initial="" minRows={5} /> },
  ],
};

export default entry;
