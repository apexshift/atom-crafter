import React from 'react';
import Button from './Button.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const entry: CatalogueEntry = {
  name: 'Button',
  category: 'Controls',
  description: 'The one button: icon-only or text, with active, danger and disabled states, all from --button-* tokens.',
  examples: [
    { label: 'Icon-only', render: () => <Button icon="+" aria-label="Add" /> },
    { label: 'Icon-only, active', render: () => <Button icon="⚙" aria-label="Settings" active aria-pressed /> },
    { label: 'Icon-only, danger', render: () => <Button icon="✕" aria-label="Remove" danger /> },
    { label: 'Text', render: () => <Button>Apply</Button> },
    { label: 'Icon and text', render: () => <Button icon="+">Add layer</Button> },
    { label: 'Disabled', render: () => <Button disabled>Unavailable</Button> },
  ],
};

export default entry;
