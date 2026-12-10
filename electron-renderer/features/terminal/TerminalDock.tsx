import './TerminalDock.css';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import TerminalPane from './TerminalPane.jsx';
import type { TerminalPaneHandle } from './TerminalPane.jsx';
import Select from '../../primitives/ui/Select.jsx';
import { PlusIcon, CloseIcon, ChevronDownIcon } from '../../primitives/icons/index.ts';
import { ipc } from '../../platform/ipc.ts';
import ShortcutTooltip from '../../primitives/shortcuts/ShortcutTooltip.tsx';

// The bottom terminal dock: tab bar, drag-to-resize top edge, one pty per tab.
//
// AtomCrafter can't anticipate the toolchain of a project it didn't create — the
// package manager, the test runner, the coding agent — so rather than guessing
// at each, it hands over the shell you already have, already in the project.
//
// Ported from Meno's TabbedTerminal, with its zustand store replaced by local
// state and its per-project keying dropped: AtomCrafter has one project open at a
// time, so a project switch retires the dock's terminals instead.
//
// Height is owned by App and shared with the code dock (same bottom slot).

const MODE_KEY = 'atomcrafter.terminal.autoLaunch';
const CUSTOM_KEY = 'atomcrafter.terminal.autoLaunchCustom';

type AutoLaunchMode = 'none' | 'claude' | 'codex' | 'custom';

const AUTO_LAUNCH_OPTIONS: Array<{ value: AutoLaunchMode; label: string }> = [
  { value: 'none', label: 'Shell only' },
  { value: 'claude', label: 'Claude Code' },
  { value: 'codex', label: 'Codex' },
  { value: 'custom', label: 'Custom…' },
];

function isAutoLaunchMode(value: string): value is AutoLaunchMode {
  return value === 'none' || value === 'claude' || value === 'codex' || value === 'custom';
}

const readStored = (key: string, fallback: string): string => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode / quota — the setting just won't persist */
  }
};

// --- Tab labels ------------------------------------------------------------

const MAX_LABEL = 22;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

export interface TerminalTab {
  id: string;
  oscTitle: string;
  processName: string;
}

// Login shells are invoked as `-zsh`; the dash isn't part of the name.
const stripLoginDash = (name: string): string => (name.startsWith('-') ? name.slice(1) : name);

// A label that is only a path (no spaces) is almost always the cwd —
// oh-my-zsh's default title is the truncated cwd. Its tail is the useful part
// but truncation keeps the head, so collapse it to the basename first. Titles
// with spaces ("feat: split a/b") are left alone.
const shortenPathLike = (label: string): string => {
  if (/\s/.test(label) || !label.includes('/')) return label;
  const parts = label.split('/').filter(Boolean);
  return parts[parts.length - 1] || label;
};

function cleanLabel(raw: string): string {
  // Flatten the whitespace a multi-line or padded title would otherwise carry
  // into the tab bar. Control chars become spaces rather than being dropped —
  // deleting the newline in 'build\nfinished' would read as 'buildfinished'.
  const flat = raw.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
  const short = shortenPathLike(flat);
  return short.length <= MAX_LABEL ? short : `${short.slice(0, MAX_LABEL - 1).trimEnd()}…`;
}

// What a tab shows, in preference order: the OSC title the foreground program
// set, else the pty's foreground process name, else its 1-based position.
//
// The number is a real fallback, not a legacy path: a plain login zsh emits no
// OSC title at all (macOS's /etc/zshrc gates its title hook on
// TERM_PROGRAM=Apple_Terminal, and main reports 'atomcrafter'), and the process name
// only arrives once main has polled the pty.
export function tabLabel(tab: TerminalTab, index: number): string {
  return cleanLabel(tab.oscTitle || stripLoginDash(tab.processName)) || `${index + 1}`;
}

// Four shells all report "zsh", which makes the tab bar useless for telling
// them apart — so a label that isn't unique gets its position appended. Tabs
// whose foreground program named itself keep the name alone.
export function tabLabels(tabs: TerminalTab[]): string[] {
  const raw = tabs.map(tabLabel);
  const counts = new Map<string, number>();
  for (const label of raw) counts.set(label, (counts.get(label) || 0) + 1);
  return raw.map((label, i) => ((counts.get(label) || 0) > 1 ? `${label} ${i + 1}` : label));
}

function asTerminalProcessEvent(data: unknown): { id: string; name: string } | null {
  if (!data || typeof data !== 'object') return null;
  const id = Reflect.get(data, 'id');
  const name = Reflect.get(data, 'name');
  if (typeof id !== 'string' || typeof name !== 'string') return null;
  return { id, name };
}

export interface TerminalDockProps {
  projectPath: string;
  open: boolean;
  onClose: () => void;
  height: number;
  onHeightChange: (height: number) => void;
  clampDockHeight: (height: number, windowHeight: number) => number;
}

// ---------------------------------------------------------------------------

export default function TerminalDock({
  projectPath,
  open,
  onClose,
  height,
  onHeightChange,
  clampDockHeight,
}: TerminalDockProps) {
  const [tabs, setTabs] = useState<TerminalTab[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const nextNumber = useRef(1);
  // The project-switch cleanup below has to see the tabs as they are when it
  // runs, not as they were on the render that registered it.
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const [dragging, setDragging] = useState(false);

  const [mode, setMode] = useState<AutoLaunchMode>(() => {
    const stored = readStored(MODE_KEY, 'none');
    return isAutoLaunchMode(stored) ? stored : 'none';
  });
  const [custom, setCustom] = useState(() => readStored(CUSTOM_KEY, ''));

  const paneRefs = useRef(new Map<string, TerminalPaneHandle>());

  // What a new tab runs once its shell settles. Read when the pty starts, so
  // changing it affects the next terminal rather than the ones already open.
  const autoLaunch =
    mode === 'claude' ? 'claude' : mode === 'codex' ? 'codex' : mode === 'custom' ? custom : '';

  const createTab = useCallback(() => {
    const id = `${projectPath}:term-${nextNumber.current++}`;
    setTabs((prev) => [...prev, { id, oscTitle: '', processName: '' }]);
    setActiveId(id);
  }, [projectPath]);

  const closeTab = useCallback(
    (id: string) => {
      ipc.terminal.close({ id });
      paneRefs.current.delete(id);
      const index = tabs.findIndex((t) => t.id === id);
      const next = tabs.filter((t) => t.id !== id);
      setTabs(next);
      // Fall through to whichever tab slid into the closed one's place.
      if (activeId === id) setActiveId(next[Math.min(index, next.length - 1)]?.id ?? null);
    },
    [tabs, activeId]
  );

  // A project switch retires every pty: the ids are keyed to the old path, and
  // the shells sit in a directory the app no longer has open.
  const seeded = useRef(false);
  useEffect(() => {
    return () => {
      for (const tab of tabsRef.current) ipc.terminal.close({ id: tab.id });
      paneRefs.current.clear();
      nextNumber.current = 1;
      seeded.current = false;
      setTabs([]);
      setActiveId(null);
    };
  }, [projectPath]);

  // Open with one terminal ready. The `seeded` guard rather than `tabs.length`
  // alone: React 18's StrictMode remounts effects before the first setState has
  // flushed, so a length check on its own opens a second, redundant shell.
  useEffect(() => {
    if (!open || seeded.current) return;
    seeded.current = true;
    createTab();
  }, [open, createTab]);

  // Foreground process name for every pty, pushed by main only when it changes
  // — one listener for the whole dock rather than one per pane.
  useEffect(() => {
    return ipc.terminal.onProcess((raw) => {
      const event = asTerminalProcessEvent(raw);
      if (!event) return;
      const { id, name } = event;
      setTabs((prev) =>
        prev.some((t) => t.id === id && t.processName !== name)
          ? prev.map((t) => (t.id === id ? { ...t, processName: name } : t))
          : prev
      );
    });
  }, []);

  const setTabTitle = useCallback((id: string, oscTitle: string) => {
    // A shell re-emits its OSC title on every prompt; bail on repeats rather
    // than re-rendering the whole tab bar for nothing.
    setTabs((prev) =>
      prev.some((t) => t.id === id && t.oscTitle !== oscTitle)
        ? prev.map((t) => (t.id === id ? { ...t, oscTitle } : t))
        : prev
    );
  }, []);

  // --- Resize ------------------------------------------------------------

  const onHandleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = height;
    setDragging(true);

    // Dragging up (a smaller clientY) makes the dock taller.
    const onMove = (ev: PointerEvent) =>
      onHeightChange(clampDockHeight(startHeight + (startY - ev.clientY), window.innerHeight));
    const onUp = (ev: PointerEvent) => {
      onMove(ev);
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Re-fit the visible terminal whenever the space it has changes. Each pane
  // carries its own ResizeObserver, but a tab switch reveals one that was
  // display:none and so never saw the resize — this covers that.
  useLayoutEffect(() => {
    if (!open || !activeId) return;
    const pane = paneRefs.current.get(activeId);
    // A frame's grace, so the pane has its final size before it measures.
    const raf = requestAnimationFrame(() => {
      pane?.fit();
      pane?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [open, activeId, height]);

  const setPaneRef = useCallback((id: string, ref: TerminalPaneHandle | null) => {
    if (ref) paneRefs.current.set(id, ref);
    else paneRefs.current.delete(id);
  }, []);

  const labels = tabLabels(tabs);

  return (
    // Kept mounted while hidden: unmounting disposes every xterm and loses the
    // scrollback, so toggling the dock would wipe whatever was on screen.
    <div className={`term-dock ${open ? 'on' : ''} ${dragging ? 'dragging' : ''}`} style={{ height: open ? height : 0 }}>
      <div
        className={`term-resize ${dragging ? 'on' : ''}`}
        onPointerDown={onHandleDown}
        title="Drag to resize"
      />

      <div className="term-bar">
        <div className="term-tabs">
          {tabs.map((tab, i) => (
            <button
              key={tab.id}
              className={`term-tab ${tab.id === activeId ? 'on' : ''}`}
              onClick={() => setActiveId(tab.id)}
              title={tab.oscTitle || tab.processName || undefined}
            >
              <span className="term-tab-label">{labels[i]}</span>
              {tabs.length > 1 && (
                <span
                  className="term-tab-x"
                  title="Close terminal"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                >
                  <CloseIcon size={10} />
                </span>
              )}
            </button>
          ))}
          <button className="ghost term-add" title="New terminal" onClick={createTab}>
            <PlusIcon size={13} />
          </button>
        </div>

        <div className="term-bar-right">
          {mode === 'custom' && (
            <input
              className="term-custom"
              value={custom}
              placeholder="e.g. bun run watch"
              title="Run once in each new terminal"
              onChange={(e) => {
                setCustom(e.target.value);
                store(CUSTOM_KEY, e.target.value);
              }}
            />
          )}
          <Select
            className="term-launch"
            value={mode}
            options={AUTO_LAUNCH_OPTIONS}
            onChange={(v) => {
              setMode(v);
              store(MODE_KEY, v);
            }}
          />
          <ShortcutTooltip commandId="toggleTerminal" label="Hide Terminal" side="bottom">
            <button className="ghost" aria-label="Hide Terminal" onClick={onClose}>
              <ChevronDownIcon size={13} />
            </button>
          </ShortcutTooltip>
        </div>
      </div>

      <div className="term-panes">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className="term-pane-wrap"
            style={{ display: tab.id === activeId ? 'block' : 'none' }}
          >
            <TerminalPane
              ref={(ref: TerminalPaneHandle | null) => setPaneRef(tab.id, ref)}
              terminalId={tab.id}
              projectPath={projectPath}
              autoLaunch={autoLaunch}
              onTitleChange={(title: string) => setTabTitle(tab.id, title)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
