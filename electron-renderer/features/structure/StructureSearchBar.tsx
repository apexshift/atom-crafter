import React, { useRef, useState } from 'react';
import { useDomListener } from '../../framework/index.ts';
import { FilterIcon, SearchIcon } from '../../primitives/icons/index.ts';
import { STRUCTURE_FILTER_ROWS, type StructureFilter } from './rowSearch.ts';

export default function StructureSearchBar({
  query,
  filter,
  inputRef,
  onQuery,
  onFilter,
}: {
  query: string;
  filter: StructureFilter;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onQuery: (value: string) => void;
  onFilter: (value: StructureFilter) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useDomListener(() => document, 'mousedown', (e) => {
    if (rootRef.current && e.target instanceof Node && !rootRef.current.contains(e.target)) {
      setOpen(false);
    }
  });
  // widget-local: Escape closes the structure filter menu, a convention of the popover and not a command.
  useDomListener(() => document, 'keydown', (e) => {
    if (e instanceof KeyboardEvent && e.key === 'Escape') setOpen(false);
  });

  return (
    <div className="structure-search" ref={rootRef}>
      <label className="structure-search-field">
        <SearchIcon size={13} />
        <input
          ref={inputRef}
          className="structure-search-input"
          aria-label="Search structure"
          placeholder="Search structure"
          spellCheck={false}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </label>
      <button
        type="button"
        className={`structure-search-filter${filter !== 'all' ? ' is-active' : ''}`}
        aria-label="Filter structure"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <FilterIcon size={13} />
      </button>
      {open ? (
        <div className="structure-filter-menu" role="menu" aria-label="Filter structure">
          {STRUCTURE_FILTER_ROWS.map((row) => (
            <React.Fragment key={row.id}>
              {row.divideBefore ? <div className="structure-filter-divider" /> : null}
              <button
                type="button"
                role="menuitemradio"
                aria-checked={filter === row.id}
                className={`structure-filter-item${row.indent ? ' is-indent' : ''}${filter === row.id ? ' is-checked' : ''}`}
                onClick={() => {
                  onFilter(row.id);
                  setOpen(false);
                }}
              >
                <span>{row.label}</span>
                {filter === row.id ? <span aria-hidden="true">✓</span> : null}
              </button>
            </React.Fragment>
          ))}
        </div>
      ) : null}
    </div>
  );
}
