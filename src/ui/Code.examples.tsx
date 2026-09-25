import React from 'react';
import Code from './Code.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const entry: CatalogueEntry = {
  name: 'Code',
  category: 'Display',
  description: 'A read-only, highlighted code block for diffs and old versions.',
  examples: [
    { label: 'CSS', render: () => <Code language="css" text={'.card {\n  padding: 1rem;\n}'} /> },
    { label: 'HTML', render: () => <Code language="html" text={'<main><h1>Hello</h1></main>'} /> },
    { label: 'Plain text', render: () => <Code text="No language, no highlighting." /> },
    { label: 'Capped height', render: () => <Code language="javascript" maxHeight={60} text={'const a = 1;\n'.repeat(12)} /> },
  ],
};

export default entry;
