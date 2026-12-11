// consumer: the title-bar page switcher; specific chrome, a relocation candidate.
import React, { useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { comparePageNames, isCollectionRoute } from '../../../engine/page/pageOrder.js';
import { FileIcon, CollectionIcon, ChevronDownIcon, CheckIcon } from '../icons/index.ts';
import { useDomListener, useFocusOnMount } from '../../framework/index.ts';

export interface PageSwitcherPage {
  name: string;
  route: string;
  path: string;
}

export interface PageSwitcherProps {
  pages?: PageSwitcherPage[] | null;
  currentPage?: PageSwitcherPage | null;
  onSelect: (page: PageSwitcherPage) => void;
}

// Generated routes read the same here as in the Pages panel — same glyph,
// same purple.
const PageGlyph = ({ page, size }: { page?: Pick<PageSwitcherPage, 'name'> | null; size: number }) =>
  isCollectionRoute(page?.name) ? <CollectionIcon size={size} /> : <FileIcon size={size} />;

const pretty = (p: PageSwitcherPage) => p.name.replace(/\.(astro|mdx?)$/i, '');

// Title-bar page switcher: shows the current page, opens a searchable list
// of the project's pages (name or route), picking one switches to it.
export default function PageSwitcher({ pages, currentPage, onSelect }: PageSwitcherProps): React.JSX.Element {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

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

  const pick = (p: PageSwitcherPage | undefined) => {
    close();
    if (p && p.path !== currentPage?.path) onSelect(p);
  };

  return (
    <>
      <button
        ref={btnRef}
        className={`page-switch-btn ${isCollectionRoute(currentPage?.name) ? 'collection' : ''}`}
        title="Switch page"
        onClick={toggle}
      >
        <PageGlyph page={currentPage} size={12} />
        <span className="page-switch-label">{currentPage ? pretty(currentPage) : 'No page'}</span>
        <ChevronDownIcon size={10} className="page-switch-chevron" />
      </button>

      {pos && (
        <PageMenu pages={pages} currentPage={currentPage} pos={pos} btnRef={btnRef} onPick={pick} onClose={close} />
      )}
    </>
  );
}

function PageMenu({
  pages,
  currentPage,
  pos,
  btnRef,
  onPick,
  onClose,
}: {
  pages: PageSwitcherPage[] | null | undefined;
  currentPage: PageSwitcherPage | null | undefined;
  pos: { left: number; top: number };
  btnRef: React.RefObject<HTMLButtonElement | null>;
  onPick: (page: PageSwitcherPage | undefined) => void;
  onClose: () => void;
}): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const popRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const q = query.trim().toLowerCase();
  const filtered = (pages || [])
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.route.toLowerCase().includes(q))
    .sort((a, b) => comparePageNames(a.name, b.name));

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
  // widget-local: Escape closes the page switcher.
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
      if (filtered.length) onPick(filtered[Math.min(highlight, filtered.length - 1)]);
    }
  };

  return (
    <div ref={popRef} className="page-menu" style={{ left: pos.left, top: pos.top }}>
      <input
        ref={inputRef}
        className="page-menu-search"
        value={query}
        placeholder="Search pages…"
        spellCheck={false}
        onChange={(e) => {
          setQuery(e.target.value);
          setHighlight(0);
        }}
        onKeyDown={onInputKey}
      />
      <div className="page-menu-list">
        {filtered.map((p, i) => {
          const cur = p.path === currentPage?.path;
          return (
            <div
              key={p.path}
              className={`page-menu-item ${isCollectionRoute(p.name) ? 'collection' : ''} ${
                i === highlight ? 'highlight' : ''
              } ${cur ? 'current' : ''}`}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => onPick(p)}
            >
              <PageGlyph page={p} size={12} />
              <span className="page-menu-name">{pretty(p)}</span>
              <span className="page-menu-route">{p.route}</span>
              {cur && <CheckIcon size={11} />}
            </div>
          );
        })}
        {filtered.length === 0 && <div className="page-menu-empty">No matching pages</div>}
      </div>
    </div>
  );
}
