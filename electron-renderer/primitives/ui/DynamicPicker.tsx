// consumer: title-bar entry picker for a dynamic route. Same button and menu as the page switcher.
import React, { useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { CheckIcon, ChevronDownIcon, FileIcon } from '../icons/index.ts';
import { useDomListener, useFocusOnMount } from '../../framework/index.ts';

// Which entry of a dynamic route ([slug].astro) the canvas is rendered against.
//
// The route itself is a pattern, so there is nothing to preview until one of
// getStaticPaths' entries is chosen — /posts/[slug] is a 404, /posts/hello is a
// page. Only the data changes here: the template is shared by every entry, so
// whatever gets edited applies to all of them.
//
// Every option is a page that a collection generates, so it reads as one: the
// same button, glyph, and purple the page switcher gives a generated route.
// The list is as long as the collection is, so it is always searchable.

export interface DynamicPickerEntry {
  label: string;
}

export interface DynamicPickerProps {
  entries: DynamicPickerEntry[];
  index: number;
  onPick: (index: number) => void;
  error?: string | null;
  pattern?: string;
}

export default function DynamicPicker({ entries, index, onPick, error, pattern }: DynamicPickerProps): React.JSX.Element {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const current = entries[index];

  const toggle = () => {
    const btn = btnRef.current;
    if (pos || !btn) {
      setPos(null);
      return;
    }
    const r = btn.getBoundingClientRect();
    setPos({ left: Math.max(8, r.left + r.width / 2 - 140), top: r.bottom + 6 });
  };

  const close = () => setPos(null);

  const pick = (i: number | undefined) => {
    close();
    if (i != null && i !== index) onPick(i);
  };

  if (error) {
    return (
      <span className="route-chip is-error" title={error}>
        getStaticPaths failed
      </span>
    );
  }
  if (!entries.length) {
    return (
      <span
        className="route-chip"
        title={`${pattern} has no paths to preview — getStaticPaths returned nothing.`}
      >
        No paths
      </span>
    );
  }

  return (
    <>
      <button
        ref={btnRef}
        className="route-picker page-switch-btn collection"
        title="Which entry the canvas is showing"
        onClick={toggle}
      >
        <FileIcon size={12} />
        <span className="page-switch-label">{current?.label ?? 'No entry'}</span>
        <ChevronDownIcon size={10} className="page-switch-chevron" />
      </button>

      {pos && <EntryMenu entries={entries} index={index} pos={pos} btnRef={btnRef} onPick={pick} onClose={close} />}
    </>
  );
}

function EntryMenu({
  entries,
  index,
  pos,
  btnRef,
  onPick,
  onClose,
}: {
  entries: DynamicPickerEntry[];
  index: number;
  pos: { left: number; top: number };
  btnRef: React.RefObject<HTMLButtonElement | null>;
  onPick: (index: number | undefined) => void;
  onClose: () => void;
}): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const popRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const q = query.trim().toLowerCase();
  const filtered = entries
    .map((entry, i) => ({ entry, i }))
    .filter(({ entry }) => !q || entry.label.toLowerCase().includes(q));

  useFocusOnMount(inputRef);

  useDomListener(
    () => document,
    'mousedown',
    (e) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (popRef.current && !popRef.current.contains(target) && btnRef.current && !btnRef.current.contains(target)) {
        onClose();
      }
    },
  );
  // widget-local: Escape closes the entry picker.
  useDomListener(
    () => document,
    'keydown',
    (e) => {
      if (e instanceof KeyboardEvent && e.key === 'Escape') onClose();
    },
  );

  const onInputKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered.length) onPick(filtered[Math.min(highlight, filtered.length - 1)]?.i);
    }
  };

  return (
    <div ref={popRef} className="page-menu" style={{ left: pos.left, top: pos.top }}>
      <input
        ref={inputRef}
        className="page-menu-search"
        value={query}
        placeholder="Search entries…"
        spellCheck={false}
        onChange={(e) => {
          setQuery(e.target.value);
          setHighlight(0);
        }}
        onKeyDown={onInputKey}
      />
      <div className="page-menu-list">
        {filtered.map(({ entry, i }, n) => {
          const cur = i === index;
          return (
            <div
              key={i}
              className={`page-menu-item collection ${n === highlight ? 'highlight' : ''} ${cur ? 'current' : ''}`}
              onMouseEnter={() => setHighlight(n)}
              onClick={() => onPick(i)}
            >
              <FileIcon size={12} />
              <span className="page-menu-name">{entry.label}</span>
              {cur && <CheckIcon size={11} />}
            </div>
          );
        })}
        {filtered.length === 0 && <div className="page-menu-empty">No matching entries</div>}
      </div>
    </div>
  );
}
