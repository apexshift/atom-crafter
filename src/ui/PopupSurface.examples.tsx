import React from 'react';
import PopupSurface from './PopupSurface.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

// The surface is position: fixed, so each example pins it inline to stay in its frame.
const inline: React.CSSProperties = { position: 'static', display: 'inline-block' };

const entry: CatalogueEntry = {
  name: 'PopupSurface',
  category: 'Popups',
  description: 'The shared skin for popup menus and pickers: fixed-position, scrolling, bordered panel. Callers add position and content.',
  examples: [
    {
      label: 'With a short list',
      render: () => (
        <PopupSurface style={inline}>
          <div>First</div>
          <div>Second</div>
          <div>Third</div>
        </PopupSurface>
      ),
    },
    {
      label: 'Capped height scrolls',
      render: () => (
        <PopupSurface style={{ ...inline, maxHeight: 60 }}>
          {Array.from({ length: 8 }, (_, i) => <div key={i}>Row {i + 1}</div>)}
        </PopupSurface>
      ),
    },
  ],
};

export default entry;
