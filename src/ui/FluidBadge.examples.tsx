import React from 'react';
import FluidBadge from './FluidBadge.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const link = 'https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html';

const entry: CatalogueEntry = {
  name: 'FluidBadge',
  category: 'Display',
  description: 'Flags a fluid clamp() value that fails the WCAG 1.4.4 zoom check; shows nothing when it passes.',
  examples: [
    { label: 'Error', render: () => <FluidBadge fluid={{ status: 'error', link }} /> },
    { label: 'Warning', render: () => <FluidBadge fluid={{ status: 'warning', link }} /> },
    { label: 'Passing (renders nothing)', render: () => <FluidBadge fluid={null} /> },
  ],
};

export default entry;
