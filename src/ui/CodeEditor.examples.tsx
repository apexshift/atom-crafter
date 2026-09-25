import React, { useState } from 'react';
import CodeEditor from './CodeEditor.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

function Live({ initial, language }: { initial: string; language: string }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return <CodeEditor value={value} language={language} onChange={setValue} />;
}

const entry: CatalogueEntry = {
  name: 'CodeEditor',
  category: 'Editors',
  description: 'The CodeMirror 6 editor every code field in the app is built on.',
  examples: [
    { label: 'CSS', render: () => <Live language="css" initial={'.card {\n  color: red;\n}'} /> },
    { label: 'HTML', render: () => <Live language="html" initial="<p>Hello</p>" /> },
    { label: 'Empty', render: () => <Live language="css" initial="" /> },
  ],
};

export default entry;
