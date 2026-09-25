import React from 'react';
import CustomValueEditor from './CustomValueEditor.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const anchor = { left: 40, top: 40, bottom: 64, right: 200, width: 160, height: 24 };

const entry: CatalogueEntry = {
  name: 'CustomValueEditor',
  category: 'Popups',
  description: 'The big-box popover for a value that has outgrown its field.',
  examples: [
    {
      label: 'A clamp() value',
      overlay: true,
      render: () => (
        <CustomValueEditor value="clamp(1rem, 2vw + 0.5rem, 3rem)" label="font-size" anchor={anchor} onCancel={() => {}} onSave={() => {}} />
      ),
    },
  ],
};

export default entry;
