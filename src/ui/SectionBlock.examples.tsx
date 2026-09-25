import React from 'react';
import SectionBlock from './SectionBlock.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

const entry: CatalogueEntry = {
  name: 'SectionBlock',
  category: 'Layout',
  description: 'A collapsible labelled section, optionally renamable and marked own/other.',
  examples: [
    { label: 'Collapsed', render: () => <SectionBlock label="Layout"><p>Contents</p></SectionBlock> },
    { label: 'Open', render: () => <SectionBlock label="Layout" defaultOpen><p>Contents</p></SectionBlock> },
    { label: 'Own mark', render: () => <SectionBlock label="Colour" mark="own" defaultOpen><p>Set here</p></SectionBlock> },
    { label: 'Other mark', render: () => <SectionBlock label="Colour" mark="other" defaultOpen><p>Set elsewhere</p></SectionBlock> },
    { label: 'Renamable', render: () => <SectionBlock label="Card" onRename={() => {}} defaultOpen><p>Contents</p></SectionBlock> },
  ],
};

export default entry;
