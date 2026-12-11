import { DND } from '../../../shared/canvasProtocol.ts';
import React from 'react';
import { LayoutIcon } from '../../primitives/icons/index.ts';
import SectionBlock from '../../primitives/ui/SectionBlock.tsx';
import { rankInsertItems, type RankableItem } from '../../primitives/insertRank.js';
import { setDrag, clearDrag, type DragInfo } from '../../client/drag/dragState.js';

export interface LayoutItem extends RankableItem {
  path: string;
  name: string;
  folder?: string;
}

export interface LayoutsPanelProps {
  layouts: LayoutItem[];
  onInsert: (name: string) => void;
  onDragBegin?: () => void;
}

const prettyName = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2');

// Strip the leading 'layouts/' or 'layouts' prefix to get just the subfolder.
const subfolderOf = (folder: string | undefined) => {
  if (!folder) return '';
  if (folder === 'layouts') return '';
  if (folder.startsWith('layouts/')) return folder.slice('layouts/'.length);
  return folder;
};

export default function LayoutsPanel({ layouts, onInsert, onDragBegin }: LayoutsPanelProps) {
  const [query, setQuery] = React.useState('');

  const filteredLayouts = rankInsertItems(layouts, query);

  const groups = React.useMemo(() => {
    const byFolder = new Map<string, LayoutItem[]>();
    for (const l of filteredLayouts) {
      const key = subfolderOf(l.folder);
      let bucket = byFolder.get(key);
      if (!bucket) {
        bucket = [];
        byFolder.set(key, bucket);
      }
      bucket.push(l);
    }
    return [...byFolder.entries()].sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));
  }, [filteredLayouts]);

  return (
    <>
      <div className={`panel__body__search`}>
        <input
          value={query}
          placeholder="Search layouts"
          spellCheck={false}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
        />
      </div>

      <div className="panel__body__view">
        {groups.map(([folder, items]) => (
          <SectionBlock key={folder || '__root'} label={folder || 'Layouts'} defaultOpen={groups.length === 1}>
            {items.map((layout) => (
              <div
                key={layout.path}
                className="palette-item"
                draggable
                title="Drag into Structure, or double-click to add to the page"
                onDragStart={(e: React.DragEvent<HTMLDivElement>) => {
                  e.dataTransfer.setData(DND.component, layout.name);
                  e.dataTransfer.effectAllowed = 'copy';
                  // DragInfo's public fields omit `name`; keep the runtime payload
                  // PalettePanel writes so consumers that still read it stay fed.
                  const info: DragInfo = { kind: 'component' };
                  Object.assign(info, { name: layout.name });
                  setDrag(info);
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
    </>
  );
}
