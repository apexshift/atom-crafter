// consumer: Panel compound component — used by App.tsx for the manager and inspector panels.
// compound component: Panel, Panel.Rail, Panel.View, Panel.Foot — compound panel shell built on the Rail primitive and panel store.
import React, {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactElement,
  type ReactNode,
} from 'react';
import Rail, { type RailTab } from './Rail.tsx';
import { useWorkspaceStore, selectPanelView, PANEL_SIDE, type PanelName } from '../../client/workspace/useWorkspaceStore.ts';
import { matchEvent } from '../../shortcuts/matcher.ts';
import { AppModeContext } from '../../shortcuts/appModeContext.ts';
import PanelErrorBoundary from './PanelErrorBoundary.tsx';

export type ViewRegistration = {
  title?: ReactNode;
  actions?: ReactNode;
  foot?: ReactNode;
};

type RegistryEntry = {
  view?: ViewRegistration;
  hook?: ViewRegistration;
};

function pickDefined(reg: ViewRegistration): ViewRegistration {
  const out: ViewRegistration = {};
  if (reg.title !== undefined) out.title = reg.title;
  if (reg.actions !== undefined) out.actions = reg.actions;
  if (reg.foot !== undefined) out.foot = reg.foot;
  return out;
}

function resolveRegistration(entry: RegistryEntry | undefined): ViewRegistration {
  if (!entry) return {};
  return { ...(entry.view ?? {}), ...(entry.hook ?? {}) };
}

type PanelContextValue = {
  name: PanelName;
  panelId: string;
  viewRegistry: Record<string, ViewRegistration>;
  registerView: (id: string, reg: ViewRegistration, source?: 'view' | 'hook') => void;
  deregisterView: (id: string, source?: 'view' | 'hook') => void;
  subscribeRegistry: (listener: () => void) => () => void;
};

const PanelContext = createContext<PanelContextValue | null>(null);
const PanelViewIdContext = createContext<string | null>(null);

function usePanelContext(): PanelContextValue {
  const ctx = useContext(PanelContext);
  if (ctx === null) throw new Error('Panel.Rail / Panel.View used outside <Panel>');
  return ctx;
}

function usePanelName(): PanelName {
  return usePanelContext().name;
}

/** Registers dynamic title / actions / foot for the enclosing Panel.View.
 *  No-ops when called outside a Panel (same soft behaviour as the old portal header). */
export function usePanelViewHead(title?: ReactNode, actions?: ReactNode, foot?: ReactNode): void {
  const viewId = useContext(PanelViewIdContext);
  const ctx = useContext(PanelContext);
  useLayoutEffect(() => {
    if (viewId === null || ctx === null) return;
    ctx.registerView(viewId, pickDefined({ title, actions, foot }), 'hook');
    return () => ctx.deregisterView(viewId, 'hook');
  }, [viewId, title, actions, foot, ctx]);
}

// ---------------------------------------------------------------------------
// Panel.Rail
// ---------------------------------------------------------------------------

export interface PanelRailProps {
  groups: RailTab[][];
  /** View tabs in the footer cluster. Their shortcuts toggle the view, same as `groups`. */
  footerTabs?: RailTab[];
  /** A group of its own above the footer cluster. */
  aboveFooter?: ReactNode;
  footer?: ReactNode;
}

function PanelRailSub({ groups, footerTabs = [], aboveFooter, footer }: PanelRailProps): React.JSX.Element {
  const { name, panelId } = usePanelContext();
  const toggleView = useWorkspaceStore((s) => s.toggleView);
  const activeView = useWorkspaceStore(selectPanelView(name));
  const appMode = useContext(AppModeContext);
  const appModeRef = useRef(appMode);
  appModeRef.current = appMode;
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const footerTabsRef = useRef(footerTabs);
  footerTabsRef.current = footerTabs;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const cmd = matchEvent(e, appModeRef.current);
      if (!cmd) return;
      const tabs = [...groupsRef.current.flat(), ...footerTabsRef.current];
      for (const tab of tabs) {
        if (tab.commandId === cmd) {
          e.preventDefault();
          toggleView(name, tab.id);
          return;
        }
      }
    };
    // global-shortcut: panel tab toggles — dispatches togglePagesPanel, toggleStructurePanel, etc. through the matcher.
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [name, toggleView]);

  const side = PANEL_SIDE[name];
  const ariaLabel = name === 'manager' ? 'Manager' : 'Inspector';

  return (
    <Rail
      id={panelId}
      aria-label={ariaLabel}
      groups={groups}
      footerTabs={footerTabs}
      aboveFooter={aboveFooter}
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
  foot?: ReactNode;
  'data-tour'?: string;
  children?: ReactNode;
}

function PanelView({ id, title, actions, foot, 'data-tour': dataTour, children }: PanelViewProps): React.JSX.Element {
  const { panelId, registerView, deregisterView } = usePanelContext();
  const name = usePanelName();
  const activeView = useWorkspaceStore(selectPanelView(name));
  const isActive = activeView === id;

  useLayoutEffect(() => {
    registerView(id, pickDefined({ title, actions, foot }), 'view');
    return () => deregisterView(id, 'view');
  }, [id, title, actions, foot, registerView, deregisterView]);

  return (
    <PanelViewIdContext.Provider value={id}>
      <div
        className="panel__body__view-root"
        data-panel-view={id}
        data-tour={dataTour}
        role="tabpanel"
        id={`${panelId}-view-${id}`}
        aria-labelledby={`${panelId}-tab-${id}`}
        tabIndex={0}
        hidden={!isActive}
      >
        <PanelErrorBoundary>{children}</PanelErrorBoundary>
      </div>
    </PanelViewIdContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Panel.Foot
// ---------------------------------------------------------------------------

export interface PanelFootProps {
  children?: ReactNode;
}

/** Declares panel-level static footer content. Rendered by the Panel root. */
function PanelFoot(_props: PanelFootProps): null {
  return null;
}

// ---------------------------------------------------------------------------
// Chrome: head + foot read the registry without re-rendering views
// ---------------------------------------------------------------------------

function PanelHead({
  panelId,
  activeView,
  registryRef,
  subscribe,
}: {
  panelId: string;
  activeView: string | null;
  registryRef: React.MutableRefObject<Record<string, RegistryEntry>>;
  subscribe: (listener: () => void) => () => void;
}): React.JSX.Element {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    const unsubscribe = subscribe(bump);
    // Catch registrations that fired before this chrome slot subscribed
    // (View effects run before later siblings' subscribe effects).
    bump();
    return unsubscribe;
  }, [subscribe]);
  const reg = resolveRegistration(activeView ? registryRef.current[activeView] : undefined);
  return (
    <div className="panel__head" id={`${panelId}-head`}>
      {reg.title}
      {reg.actions != null && <div className="panel__head__actions">{reg.actions}</div>}
    </div>
  );
}

function PanelFootSlot({
  activeView,
  registryRef,
  subscribe,
  fallback,
}: {
  activeView: string | null;
  registryRef: React.MutableRefObject<Record<string, RegistryEntry>>;
  subscribe: (listener: () => void) => () => void;
  fallback: ReactNode;
}): React.JSX.Element | null {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    const unsubscribe = subscribe(bump);
    bump();
    return unsubscribe;
  }, [subscribe]);
  const reg = resolveRegistration(activeView ? registryRef.current[activeView] : undefined);
  const content = reg.foot ?? fallback;
  if (content == null) return null;
  return <div className="panel__foot">{content}</div>;
}

// ---------------------------------------------------------------------------
// Panel root
// ---------------------------------------------------------------------------

export interface PanelProps {
  name: PanelName;
  available?: boolean;
  children?: ReactNode;
}

function partitionChildren(children: ReactNode): {
  rails: ReactElement[];
  views: ReactElement[];
  foots: ReactElement[];
  rest: ReactNode[];
} {
  const rails: ReactElement[] = [];
  const views: ReactElement[] = [];
  const foots: ReactElement[] = [];
  const rest: ReactNode[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) {
      rest.push(child);
      return;
    }
    if (child.type === PanelRailSub) rails.push(child);
    else if (child.type === PanelView) views.push(child);
    else if (child.type === PanelFoot) foots.push(child);
    else rest.push(child);
  });
  return { rails, views, foots, rest };
}

function PanelRoot({ name, available = true, children }: PanelProps): React.JSX.Element {
  const panelId = useId();
  const state = available ? 'active' : 'inactive';
  const activeView = useWorkspaceStore(selectPanelView(name));
  const registryRef = useRef<Record<string, RegistryEntry>>({});
  const listenersRef = useRef(new Set<() => void>());

  const subscribeRegistry = useCallback((listener: () => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const notify = useCallback(() => {
    listenersRef.current.forEach((l) => l());
  }, []);

  const registerView = useCallback(
    (id: string, reg: ViewRegistration, source: 'view' | 'hook' = 'view') => {
      const prev = registryRef.current[id] ?? {};
      registryRef.current = {
        ...registryRef.current,
        [id]: { ...prev, [source]: reg },
      };
      notify();
    },
    [notify],
  );

  const deregisterView = useCallback(
    (id: string, source: 'view' | 'hook' = 'view') => {
      const prev = registryRef.current[id];
      if (!prev) return;
      const nextEntry: RegistryEntry = { ...prev };
      delete nextEntry[source];
      const next = { ...registryRef.current };
      if (!nextEntry.view && !nextEntry.hook) delete next[id];
      else next[id] = nextEntry;
      registryRef.current = next;
      notify();
    },
    [notify],
  );

  const ctx = useMemo<PanelContextValue>(
    () => ({
      name,
      panelId,
      get viewRegistry() {
        const out: Record<string, ViewRegistration> = {};
        for (const [id, entry] of Object.entries(registryRef.current)) {
          out[id] = resolveRegistration(entry);
        }
        return out;
      },
      registerView,
      deregisterView,
      subscribeRegistry,
    }),
    [name, panelId, registerView, deregisterView, subscribeRegistry],
  );

  const { rails, views, foots, rest } = partitionChildren(children);
  const footFallback =
    // eslint-disable-next-line local/no-unvalidated-assertion
    foots.length > 0 ? (foots[0] as ReactElement<PanelFootProps>).props.children : null;

  const collapsed = activeView == null;

  return (
    <PanelContext.Provider value={ctx}>
      <div
        className="panel"
        data-panel={name}
        data-panel-state={state}
        role="region"
        aria-labelledby={`${panelId}-head`}
      >
        {rails}
        <div
          className={`panel__main${collapsed ? ' is-collapsed' : ''}`}
          aria-hidden={collapsed || undefined}
        >
          <PanelHead
            panelId={panelId}
            activeView={activeView}
            registryRef={registryRef}
            subscribe={subscribeRegistry}
          />
          <div className="panel__body">
            {views}
            {rest}
          </div>
          <PanelFootSlot
            activeView={activeView}
            registryRef={registryRef}
            subscribe={subscribeRegistry}
            fallback={footFallback}
          />
        </div>
      </div>
    </PanelContext.Provider>
  );
}

const Panel = Object.assign(PanelRoot, {
  Rail: PanelRailSub,
  View: PanelView,
  Foot: PanelFoot,
});

export default Panel;
