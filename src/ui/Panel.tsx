// consumer: Panel compound component — used by App.tsx for the manager and inspector panels.
// compound component: Panel, Panel.Rail, Panel.View — compound panel shell built on the Rail primitive and panel store.
import React, { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Rail, { type RailTab } from './Rail.tsx';
import { usePanelStore, selectPanelView, PANEL_SIDE, type PanelName } from '../store/panels.ts';
import { matchEvent } from '../shortcuts/matcher.ts';
import { AppModeContext } from '../shortcuts/appModeContext.ts';

const PanelContext = createContext<PanelName | null>(null);

// Context providing the header DOM element for PanelViewHeader portals.
export const PanelViewHeaderContext = createContext<HTMLDivElement | null>(null);

/** Renders title + actions into the nearest Panel.View's header via a portal.
 *  Use this in panels that own their own header state (dynamic title, action buttons). */
export function PanelViewHeader({ title, actions }: { title?: ReactNode; actions?: ReactNode }): React.ReactPortal | null {
  const el = useContext(PanelViewHeaderContext);
  if (!el) return null;
  return createPortal(
    <>
      {title}
      {actions != null && <div className="panel__pane__header__actions">{actions}</div>}
    </>,
    el,
  );
}

function usePanelName(): PanelName {
  const name = useContext(PanelContext);
  if (name === null) throw new Error('Panel.Rail / Panel.View used outside <Panel>');
  return name;
}

// ---------------------------------------------------------------------------
// Panel.Rail
// ---------------------------------------------------------------------------

export interface PanelRailProps {
  groups: RailTab[][];
  footer?: ReactNode;
}

function PanelRailSub({ groups, footer }: PanelRailProps): React.JSX.Element {
  const name = usePanelName();
  const railId = useId();
  const toggleView = usePanelStore((s) => s.toggleView);
  const activeView = usePanelStore(selectPanelView(name));
  const appMode = useContext(AppModeContext);
  const appModeRef = useRef(appMode);
  appModeRef.current = appMode;
  const groupsRef = useRef(groups);
  groupsRef.current = groups;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const cmd = matchEvent(e, appModeRef.current);
      if (!cmd) return;
      for (const group of groupsRef.current) {
        for (const tab of group) {
          if (tab.commandId === cmd) {
            e.preventDefault();
            toggleView(name, tab.id);
            return;
          }
        }
      }
    };
    // global-shortcut: panel tab toggles — dispatches togglePagesPanel, toggleNavigatorPanel, etc. through the matcher.
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [name, toggleView]);

  const side = PANEL_SIDE[name];
  const ariaLabel = name === 'manager' ? 'Manager' : 'Inspector';

  return (
    <Rail
      id={railId}
      aria-label={ariaLabel}
      groups={groups}
      active={activeView}
      onSelect={(id) => toggleView(name, id)}
      side={side}
      footer={footer}
    />
  );
}

// ---------------------------------------------------------------------------
// Panel.View
// ---------------------------------------------------------------------------

export interface PanelViewProps {
  id: string;
  title?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  'data-tour'?: string;
  children: ReactNode;
}

function PanelView({ id, title, actions, footer, 'data-tour': dataTour, children }: PanelViewProps): React.JSX.Element | null {
  const [headerEl, setHeaderEl] = useState<HTMLDivElement | null>(null);
  const name = usePanelName();
  const activeView = usePanelStore(selectPanelView(name));
  if (activeView !== id) return null;
  return (
    <PanelViewHeaderContext.Provider value={headerEl}>
      <div className="panel__pane" data-panel-view={id} data-tour={dataTour}>
        <div className="panel__pane__header" ref={setHeaderEl}>
          {title}
          {actions != null && <div className="panel__pane__header__actions">{actions}</div>}
        </div>
        <div className="panel__pane__body">{children}</div>
        {footer != null && <div className="panel__pane__footer">{footer}</div>}
      </div>
    </PanelViewHeaderContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Panel root
// ---------------------------------------------------------------------------

export interface PanelProps {
  name: PanelName;
  available?: boolean;
  children: ReactNode;
}

function PanelRoot({ name, available = true, children }: PanelProps): React.JSX.Element {
  const state = available ? 'active' : 'inactive';
  return (
    <PanelContext.Provider value={name}>
      <div className="panel" data-panel={name} data-panel-state={state}>
        {children}
      </div>
    </PanelContext.Provider>
  );
}

const Panel = Object.assign(PanelRoot, {
  Rail: PanelRailSub,
  View: PanelView,
});

export default Panel;
