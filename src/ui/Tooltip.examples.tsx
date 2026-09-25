import React from 'react';
import Tooltip from './Tooltip.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const entry: CatalogueEntry = {
  name: 'Tooltip',
  category: 'Display',
  description: 'The one custom tooltip: shown on hover or focus after a delay, portaled to <body>, placed beside its anchor.',
  examples: [
    {
      label: 'Right of the anchor',
      render: () => (
        <Tooltip content="Shown after a short hover" placement="right-start">
          <button type="button">Hover me</button>
        </Tooltip>
      ),
    },
    {
      label: 'Centred above',
      render: () => (
        <Tooltip content="Centred on its anchor" placement="top-center" delay={0}>
          <button type="button">No delay</button>
        </Tooltip>
      ),
    },
    {
      label: 'Long content',
      render: () => (
        <Tooltip content={'A longer note that wraps. '.repeat(8)} placement="bottom-center" delay={0}>
          <button type="button">Wraps</button>
        </Tooltip>
      ),
    },
  ],
};

export default entry;
