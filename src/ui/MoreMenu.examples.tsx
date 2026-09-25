import React from 'react';
import MoreMenu from './MoreMenu.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const entry: CatalogueEntry = {
  name: 'MoreMenu',
  category: 'Popups',
  description: 'The ⋯ overflow menu, portaled to body so a scrolling row cannot clip it.',
  examples: [
    {
      label: 'Mixed items',
      render: () => (
        <MoreMenu
          items={[
            { label: 'Rename', onSelect: () => {} },
            { label: 'Unavailable', disabled: true },
            { label: 'Delete', danger: true, onSelect: () => {} },
          ]}
        />
      ),
    },
  ],
};

export default entry;
