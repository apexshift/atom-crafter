// consumer: command palette modal — mounted directly by App.tsx
import React, { useContext, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { listCommands, invoke } from './commandRegistry.ts';
import { commandIsOffered } from './matcher.ts';
import { AppModeContext } from './appModeContext.ts';
import { rankInsertItems, type RankableItem } from '../../primitives/insertRank.ts';
import { acceleratorParts } from '../../../shared/shortcuts/acceleratorParts.ts';
import KeycapChip from '../../primitives/shortcuts/KeycapChip.tsx';
import { SearchIcon } from '../../primitives/icons/index.ts';
import { ipc } from '../../platform/ipc.ts';
import { useExternalSync } from '../../framework';
import type { Shortcut } from '../../../shared/shortcuts/registry.ts';

// RankableItem-compatible wrapper — all extra fields are unknown-typed to
// satisfy the index signature, so we carry the original shortcut alongside.
interface CmdRankable extends RankableItem {
  shortcut: Shortcut;
}

function toRankable(cmd: Shortcut): CmdRankable {
  return {
    shortcut: cmd,
    label: cmd.label,
    search: `${cmd.label} ${cmd.description}`,
    sub: cmd.description,
  };
}

interface CommandPaletteProps {
  onClose: () => void;
  /** Override registry for tests. */
  commands?: readonly Shortcut[];
}

export default function CommandPalette({ onClose, commands }: CommandPaletteProps): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const platform = ipc.platform;
  const mode = useContext(AppModeContext);

  const allItems = useMemo(
    // Filter self: opening the palette from inside the palette would silently
    // do nothing (no handler registered), and searching for yourself is a dead end.
    () => (commands ?? listCommands())
      .filter((c) => c.id !== 'commandPalette' && commandIsOffered(c, mode))
      .map(toRankable),
    [commands, mode],
  );

  const results = useMemo(
    () => rankInsertItems(allItems, query).slice(0, 50),
    [allItems, query],
  );

  const changeQuery = (next: string) => {
    setQuery(next);
    setHighlight(0);
  };

  useExternalSync(() => {
    const el = listRef.current?.children[highlight];
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [highlight]);

  const run = (item: CmdRankable) => {
    invoke(item.shortcut.id);
    onClose();
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = results[highlight];
      if (item) run(item);
    }
  };

  return (
    <div className="insert-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="insert-palette cmd-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        onKeyDown={onKeyDown}
      >
        <div className="insert-search-row">
          <SearchIcon size={14} />
          <input
            autoFocus
            value={query}
            placeholder="Search commands…"
            spellCheck={false}
            onChange={(e) => changeQuery(e.target.value)}
          />
        </div>
        <div className="insert-results" ref={listRef}>
          {results.map((item, i) => {
            const cmd = item.shortcut;
            return (
              <div
                key={cmd.id}
                className={`insert-item cmd-palette-item ${i === highlight ? 'highlight' : ''}`}
                onMouseEnter={() => setHighlight(i)}
                onClick={() => run(item)}
              >
                <span className="insert-item-label">{cmd.label}</span>
                <span className="insert-item-sub cmd-palette-desc">{cmd.description}</span>
                {cmd.keys[0] && (
                  <span className="cmd-palette-keys">
                    <KeycapChip parts={acceleratorParts(cmd.keys[0], platform)} />
                  </span>
                )}
              </div>
            );
          })}
          {results.length === 0 && <div className="props-empty">No commands match.</div>}
        </div>
      </div>
    </div>
  );
}
