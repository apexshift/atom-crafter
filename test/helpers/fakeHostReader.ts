// A host reader for tests: the same { getState, subscribe } shape the style
// store adapter gives production, holding plain state the test controls.
import type { HostReader, HostSnapshot } from '../../electron-renderer/features/style-panel/lib/host-reader'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { bp } from './breakpoints'

const EMPTY: HostSnapshot = {
  projectPath: null,
  nodes: [],
  selectedId: null,
  selectedIds: [],
  activeBreakpoint: bp('desktop'),
  breakpoints: DEFAULT_BREAKPOINTS,
  files: [],
  astroFiles: [],
  openFilePath: null,
  historyTick: 0,
  renderedClasses: [],
  projectClasses: [],
  markupClasses: [],
  differingBreakpoints: [],
  differingProperties: [],
  acceptsClass: () => false,
  writeStyleNode: null,
  selectNode: null,
  addClass: null,
  renameClass: null,
  onSpacingHover: null,
  pathOf: null,
  recordUndo: null,
  commitElementSheet: null,
  notify: null,
  openComponent: null,
}

export type FakeHostReader = HostReader & {
  /** Merge into the state and notify subscribers, as a host write would. */
  set: (patch: Partial<HostSnapshot>) => void
}

export function fakeHostReader(initial: Partial<HostSnapshot> = {}): FakeHostReader {
  let state: HostSnapshot = { ...EMPTY, ...initial }
  const listeners = new Set<() => void>()
  return {
    getState: () => state,
    subscribe: (fn) => {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    set: (patch) => {
      state = { ...state, ...patch }
      for (const fn of listeners) fn()
    },
  }
}
