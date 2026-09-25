import React from 'react';
import InsertSearch from './InsertSearch.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const components = [{ name: 'Card' }, { name: 'Hero', folder: 'sections' }, { name: 'Layout', isLayout: true }];

const entry: CatalogueEntry = {
  name: 'InsertSearch',
  category: 'Popups',
  description: 'The quick-insert palette: components, HTML tags and other nodes, fuzzy-ranked.',
  examples: [
    { label: 'With components', overlay: true, render: () => <InsertSearch components={components} onInsert={() => {}} onClose={() => {}} /> },
    { label: 'No components', overlay: true, render: () => <InsertSearch onInsert={() => {}} onClose={() => {}} /> },
  ],
};

export default entry;
