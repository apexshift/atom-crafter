import React, { useState } from 'react';
import CodeEditor from './CodeEditor.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

function Live({ initial, language }: { initial: string; language: string }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return <CodeEditor value={value} language={language} onChange={setValue} />;
}

function WithCursor({ initial }: { initial: string }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  const [pos, setPos] = useState(0);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
      <CodeEditor value={value} language="css" onChange={setValue} onSelectionChange={setPos} />
      <span style={{ fontFamily: 'var(--font-family-mono)', fontSize: 11, color: 'var(--color-text-tertiary)' }}>
        cursor: {pos}
      </span>
    </div>
  );
}

const HIGHLIGHT_CSS = `.card {\n  color: red;\n  font-size: 14px;\n}`;

const entry: CatalogueEntry = {
  name: 'CodeEditor',
  category: 'Editors',
  description: 'The CodeMirror 6 editor every code field in the app is built on.',
  examples: [
    { label: 'CSS', render: () => <Live language="css" initial={'.card {\n  color: red;\n}'} /> },
    { label: 'HTML', render: () => <Live language="html" initial="<p>Hello</p>" /> },
    { label: 'Empty', render: () => <Live language="css" initial="" /> },
    {
      label: 'Read-only',
      render: () => (
        <CodeEditor
          value={'.card {\n  color: red;\n}'}
          language="css"
          readOnly
        />
      ),
    },
    {
      label: 'Token highlights',
      render: () => (
        <CodeEditor
          value={HIGHLIGHT_CSS}
          language="css"
          tokenHighlights={[
            { from: 15, to: 18, className: 'cm-search-highlight' },
            { from: 34, to: 40, className: 'cm-search-highlight' },
          ]}
        />
      ),
    },
    {
      label: 'Selection change',
      render: () => <WithCursor initial={'.card {\n  color: red;\n}'} />,
    },
  ],
};

export default entry;
