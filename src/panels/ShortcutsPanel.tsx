import React, { useEffect, useRef, useState } from 'react';
import KeycapChip from '../shortcuts/KeycapChip.tsx';
import { acceleratorParts } from '../shortcuts/acceleratorParts.ts';
import { filterShortcuts } from '../shortcuts/shortcutRows.ts';
import { SHORTCUTS, CATEGORIES } from '../../shared/shortcuts/registry.ts';
import { ipc } from '../ipc/ipc.ts';
import type { Shortcut } from '../shortcuts/shortcutRows.ts';

interface ShortcutsPanelProps {
  onClose: () => void;
  /** Override registry data for tests. Defaults to the real registry. */
  commands?: readonly Shortcut[];
  /** Override categories for tests. Defaults to the real CATEGORIES. */
  categories?: readonly { id: string; label: string }[];
}

export default function ShortcutsPanel({
  onClose,
  commands = SHORTCUTS,
  categories = CATEGORIES,
}: ShortcutsPanelProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const prevFocusRef = useRef<Element | null>(null);
  const platform = ipc.platform;

  // Capture focus before the panel opens so it can be restored on close.
  useEffect(() => {
    prevFocusRef.current = document.activeElement;
    inputRef.current?.focus();
    return () => {
      if (prevFocusRef.current instanceof HTMLElement) {
        prevFocusRef.current.focus();
      }
    };
  }, []);

  const groups = filterShortcuts(commands, categories, query, import.meta.env.DEV);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'Tab') {
      // Trap focus: the only interactive element is the filter input.
      e.preventDefault();
    }
  };

  return (
    <div
      className="shortcuts-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="shortcuts-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard Shortcuts"
        onKeyDown={onKeyDown}
      >
        <div className="shortcuts-search-row">
          <input
            ref={inputRef}
            value={query}
            placeholder="Filter shortcuts…"
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="shortcuts-body">
          {groups.map((group) => (
            <React.Fragment key={group.id}>
              <div className="shortcuts-group-header">{group.label}</div>
              {group.commands.map((cmd) => (
                <div key={cmd.id} className="shortcuts-row">
                  <span className="shortcuts-label">{cmd.label}</span>
                  <span className="shortcuts-desc">{cmd.description}</span>
                  <span className="shortcuts-keys">
                    {cmd.keys.map((acc, i) => {
                      let parts: string[];
                      try {
                        parts = acceleratorParts(acc, platform);
                      } catch {
                        return null;
                      }
                      return (
                        <span
                          key={acc}
                          className={i > 0 ? 'shortcuts-alt-binding' : undefined}
                        >
                          <KeycapChip parts={parts} />
                        </span>
                      );
                    })}
                  </span>
                </div>
              ))}
            </React.Fragment>
          ))}
          {groups.length === 0 && query.trim() && (
            <div className="props-empty">No shortcuts match "{query.trim()}".</div>
          )}
        </div>
      </div>
    </div>
  );
}
