import React, { useState } from 'react';
import ExprInput from './ExprInput.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

function Live(props: { initial: string; invalid?: boolean; multiline?: boolean; placeholder?: string }): React.JSX.Element {
  const { initial, ...rest } = props;
  const [value, setValue] = useState(initial);
  return <ExprInput value={value} onChange={setValue} {...rest} />;
}

const entry: CatalogueEntry = {
  name: 'ExprInput',
  category: 'Editors',
  description: 'A small JavaScript expression field with scoped completion and atomic chips.',
  examples: [
    { label: 'Expression', render: () => <Live initial="post.title.toUpperCase()" /> },
    { label: 'Empty with placeholder', render: () => <Live initial="" placeholder="expression" /> },
    { label: 'Invalid', render: () => <Live initial="post.(" invalid /> },
    { label: 'Multiline', render: () => <Live initial={'a +\nb'} multiline /> },
  ],
};

export default entry;
