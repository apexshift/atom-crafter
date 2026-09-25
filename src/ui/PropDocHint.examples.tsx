import React from 'react';
import PropDocHint from './PropDocHint.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const entry: CatalogueEntry = {
  name: 'PropDocHint',
  category: 'Display',
  description: 'The "?" beside a prop name, showing that prop\'s own documentation.',
  examples: [
    { label: 'With text', render: () => <PropDocHint text="Where the link points." /> },
    { label: 'Long text', render: () => <PropDocHint text={'A longer note. '.repeat(12)} /> },
  ],
};

export default entry;
