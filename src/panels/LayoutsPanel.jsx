import React from 'react';
import { LayoutIcon } from '../icons/index.ts';
import SectionBlock from '../ui/SectionBlock.tsx';
import { rankInsertItems } from '../insertRank.js';
import { setDrag, clearDrag } from '../dragState.js';

const prettyName = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2');

// Strip the leading 'layouts/' or 'layouts' prefix to get just the subfolder.
const subfolderOf = (folder) => {
  if (!folder) return '';
  if (folder === 'layouts') return '';
  if (folder.startsWith('layouts/')) return folder.slice('layouts/'.length);
  return folder;
};

export default function LayoutsPanel({ layouts, onInsert, onDragBegin }) {
  const [query, setQuery] = React.useState('');

  const filteredLayouts = rankInsertItems(layouts, query);

  const groups = React.useMemo(() => {
    const byFolder = new Map();
    for (const l of filteredLayouts) {
      const key = subfolderOf(l.folder);
      if (!byFolder.has(key)) byFolder.set(key, []);
      byFolder.get(key).push(l);
    }
    return [...byFolder.entries()].sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));
  }, [filteredLayouts]);

  return (
    <div className="panel-section grow">
      <div className="panel-header">
        <h2>Layouts</h2>
      </div>

      <div style={{ padding: '0 12px 8px' }}>
        <input
          value={query}
          placeholder="Search layouts"
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="panel-body">
        {groups.map(([folder, items]) => (
          <SectionBlock key={folder || '__root'} label={folder || 'Layouts'} defaultOpen={groups.length === 1}>
            {items.map((layout) => (
              <div
                key={layout.path}
                className="palette-item"
                draggable
                title="Drag into the Navigator, or double-click to add to the page"
                onDragStart={(e) => {
                  e.dataTransfer.setData('avb/component', layout.name);
                  e.dataTransfer.effectAllowed = 'copy';
                  setDrag({ kind: 'component', name: layout.name });
                  if (onDragBegin) setTimeout(onDragBegin, 0);
                }}
                onDragEnd={clearDrag}
                onDoubleClick={() => onInsert(layout.name)}
              >
                <span className="icon"><LayoutIcon size={14} /></span>
                <span className="label">{prettyName(layout.name)}</span>
              </div>
            ))}
          </SectionBlock>
        ))}
        {filteredLayouts.length === 0 && (
          <div className="props-empty">
            {layouts.length === 0 ? (
              <>No layouts found in <code>src/layouts</code>.</>
            ) : (
              <>No layouts match "{query.trim()}".</>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
