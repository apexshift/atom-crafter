import React from 'react';
import Tooltip, { FloatingDelayGroup } from './Tooltip.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const entry: CatalogueEntry = {
  name: 'Tooltip',
  category: 'Display',
  description: 'The one custom tooltip: shown on hover or focus after a delay, portaled to <body>, placed beside its anchor.',
  examples: [
    {
      label: 'Right of the anchor',
      render: () => (
        <Tooltip content="Shown after a short hover" side="right">
          <button type="button">Hover me</button>
        </Tooltip>
      ),
    },
    {
      label: 'Long content',
      render: () => (
        <Tooltip content={'A longer note that wraps. '.repeat(8)} side="bottom" align="center" delay={0}>
          <button type="button">Wraps</button>
        </Tooltip>
      ),
    },
    {
      label: 'Delay group',
      render: () => (
        <FloatingDelayGroup delay={{ open: 600, close: 200 }} timeoutMs={400}>
          <Tooltip content="First" side="bottom" align="center">
            <button type="button">A</button>
          </Tooltip>
          <Tooltip content="Second" side="bottom" align="center">
            <button type="button">B</button>
          </Tooltip>
          <Tooltip content="Third" side="bottom" align="center">
            <button type="button">C</button>
          </Tooltip>
        </FloatingDelayGroup>
      ),
    },
  ],
};

export default entry;
