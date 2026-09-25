import React from 'react';
import PropTip from './PropTip.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const entry: CatalogueEntry = {
  name: 'PropTip',
  category: 'Display',
  description: 'The "?" beside a prop name, showing that prop\'s own documentation.',
  examples: [
    { label: 'With text', render: () => <PropTip text="Where the link points." /> },
    { label: 'Long text', render: () => <PropTip text={'A longer note. '.repeat(12)} /> },
  ],
};

export default entry;
