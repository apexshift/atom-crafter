import React, { useState } from 'react';
import CodeWindow from './CodeWindow.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

function Live(): React.JSX.Element {
  const [value, setValue] = useState('---\ntitle: Home\n---');
  return <CodeWindow title="Frontmatter" language="markdown" value={value} onChange={setValue} onClose={() => {}} />;
}

const entry: CatalogueEntry = {
  name: 'CodeWindow',
  category: 'Editors',
  description: 'A floating, draggable, resizable, non-modal window around a CodeEditor.',
  examples: [{ label: 'Frontmatter', overlay: true, render: () => <Live /> }],
};

export default entry;
