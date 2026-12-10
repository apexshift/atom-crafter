// consumer: title-bar entry picker for a dynamic route. Same button and menu as the page switcher.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { CheckIcon, ChevronDownIcon, FileIcon } from '../icons/index.ts';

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
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const q = query.trim().toLowerCase();
  const filtered = entries
    .map((entry, i) => ({ entry, i }))
    .filter(({ entry }) => !q || entry.label.toLowerCase().includes(q));
  const current = entries[index];

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    setPos({ left: Math.max(8, r.left + r.width / 2 - 140), top: r.bottom + 6 });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setHighlight(0);
    const t = setTimeout(() => inputRef.current?.focus(), 0);
    const onDown = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (
        popRef.current &&
        !popRef.current.contains(target) &&
        btnRef.current &&
        !btnRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey); // widget-local: Escape closes the entry picker.
    return () => {
      clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (i: number | undefined) => {
    setOpen(false);
    if (i != null && i !== index) onPick(i);
  };

  const onInputKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered.length) pick(filtered[Math.min(highlight, filtered.length - 1)]?.i);
    }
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
        onClick={() => setOpen((o) => !o)}
      >
        <FileIcon size={12} />
        <span className="page-switch-label">{current?.label ?? 'No entry'}</span>
        <ChevronDownIcon size={10} className="page-switch-chevron" />
      </button>

      {open && pos && (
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
                  onClick={() => pick(i)}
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
      )}
    </>
  );
}
