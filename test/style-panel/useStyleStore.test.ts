// Unit tests for useStyleStore: setHostData patches, no-op coalescing,
// setHostCallbacks (no data notify), setDifferingBreakpoints.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_COMPONENT_ACCEPTS_CLASS, useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore'
import type { HostCallbacks, HostData } from '../../electron-renderer/features/style-panel/useStyleStore'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { bp } from '../helpers/breakpoints'

const INITIAL_DATA: HostData = {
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
  acceptsClass: NO_COMPONENT_ACCEPTS_CLASS,
}

const INITIAL_CALLBACKS: HostCallbacks = {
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

function resetStore() {
  useStyleStore.setState({ ...INITIAL_DATA, ...INITIAL_CALLBACKS })
}

beforeEach(resetStore)
afterEach(resetStore)

// ---------------------------------------------------------------------------
// setHostData — data fields
// ---------------------------------------------------------------------------

describe('setHostData — data fields', () => {
  it('patches projectPath', () => {
    useStyleStore.getState().setHostData({ projectPath: '/project/foo' })
    expect(useStyleStore.getState().projectPath).toBe('/project/foo')
  })

  it('patches selectedId', () => {
    useStyleStore.getState().setHostData({ selectedId: 'node-123' })
    expect(useStyleStore.getState().selectedId).toBe('node-123')
  })

  it('patches activeBreakpoint', () => {
    useStyleStore.getState().setHostData({ activeBreakpoint: bp('tablet') })
    expect(useStyleStore.getState().activeBreakpoint).toBe('tablet')
  })

  it('patches historyTick', () => {
    useStyleStore.getState().setHostData({ historyTick: 7 })
    expect(useStyleStore.getState().historyTick).toBe(7)
  })

  it('patches nodes array', () => {
    const nodes = [{ id: 'a', kind: 'div' }]
    useStyleStore.getState().setHostData({ nodes })
    expect(useStyleStore.getState().nodes).toBe(nodes)
  })

  it('patches multiple fields in one call', () => {
    useStyleStore.getState().setHostData({ projectPath: '/foo', activeBreakpoint: bp('mobile'), historyTick: 3 })
    const s = useStyleStore.getState()
    expect(s.projectPath).toBe('/foo')
    expect(s.activeBreakpoint).toBe('mobile')
    expect(s.historyTick).toBe(3)
  })

  it('does not clobber untouched fields', () => {
    useStyleStore.getState().setHostData({ projectPath: '/foo' })
    useStyleStore.getState().setHostData({ activeBreakpoint: bp('tablet') })
    expect(useStyleStore.getState().projectPath).toBe('/foo')
  })
})

// ---------------------------------------------------------------------------
// setHostCallbacks — not host data; a new identity must not notify
// ---------------------------------------------------------------------------

describe('setHostCallbacks', () => {
  it('sets writeStyleNode', () => {
    const fn = vi.fn()
    useStyleStore.getState().setHostCallbacks({ writeStyleNode: fn })
    expect(useStyleStore.getState().writeStyleNode).toBe(fn)
    useStyleStore.getState().writeStyleNode?.('node-1', 'color: red')
    expect(fn).toHaveBeenCalledWith('node-1', 'color: red')
  })

  it('sets selectNode', () => {
    const fn = vi.fn()
    useStyleStore.getState().setHostCallbacks({ selectNode: fn })
    useStyleStore.getState().selectNode?.('node-abc')
    expect(fn).toHaveBeenCalledWith('node-abc')
  })

  it('sets addClass', () => {
    const fn = vi.fn()
    useStyleStore.getState().setHostCallbacks({ addClass: fn })
    useStyleStore.getState().addClass?.('my-class')
    expect(fn).toHaveBeenCalledWith('my-class')
  })

  it('sets pathOf', () => {
    const fn = vi.fn(() => '0.1.2')
    useStyleStore.getState().setHostCallbacks({ pathOf: fn })
    expect(useStyleStore.getState().pathOf?.('node-1')).toBe('0.1.2')
  })

  it('sets recordUndo', () => {
    const fn = vi.fn()
    useStyleStore.getState().setHostCallbacks({ recordUndo: fn })
    const cmd = { label: 'Edit styles', undo: vi.fn(), redo: vi.fn() }
    useStyleStore.getState().recordUndo?.(cmd)
    expect(fn).toHaveBeenCalledWith(cmd)
  })

  it('sets onSpacingHover', () => {
    const fn = vi.fn()
    useStyleStore.getState().setHostCallbacks({ onSpacingHover: fn })
    useStyleStore.getState().onSpacingHover?.(null)
    expect(fn).toHaveBeenCalledWith(null)
  })

  it('clears callbacks by setting null', () => {
    const fn = vi.fn()
    useStyleStore.getState().setHostCallbacks({ writeStyleNode: fn })
    useStyleStore.getState().setHostCallbacks({ writeStyleNode: null })
    expect(useStyleStore.getState().writeStyleNode).toBeNull()
  })

  it('does not notify subscribers when only callback identity changes', () => {
    const listener = vi.fn()
    const unsub = useStyleStore.subscribe(listener)
    listener.mockClear()

    useStyleStore.getState().setHostCallbacks({ writeStyleNode: vi.fn() })
    expect(listener).not.toHaveBeenCalled()

    unsub()
  })
})

// ---------------------------------------------------------------------------
// setHostData — no-op coalescing
// ---------------------------------------------------------------------------

describe('setHostData — no-op coalescing', () => {
  it('does not trigger subscriber when nothing changes', () => {
    const listener = vi.fn()
    const unsub = useStyleStore.subscribe(listener)
    listener.mockClear()

    useStyleStore.getState().setHostData({ projectPath: null }) // already null
    expect(listener).not.toHaveBeenCalled()

    unsub()
  })

  it('triggers subscriber when a field changes', () => {
    const listener = vi.fn()
    const unsub = useStyleStore.subscribe(listener)
    listener.mockClear()

    useStyleStore.getState().setHostData({ projectPath: '/new' })
    expect(listener).toHaveBeenCalledTimes(1)

    unsub()
  })

  it('triggers exactly once for a multi-field patch', () => {
    const listener = vi.fn()
    const unsub = useStyleStore.subscribe(listener)
    listener.mockClear()

    useStyleStore.getState().setHostData({ projectPath: '/new', activeBreakpoint: bp('mobile') })
    expect(listener).toHaveBeenCalledTimes(1)

    unsub()
  })
})

// ---------------------------------------------------------------------------
// setDifferingBreakpoints
// ---------------------------------------------------------------------------

describe('setDifferingBreakpoints', () => {
  it('updates differingBreakpoints', () => {
    useStyleStore.getState().setDifferingBreakpoints(['mobile', 'tablet'])
    expect(useStyleStore.getState().differingBreakpoints).toEqual(['mobile', 'tablet'])
  })

  it('does not trigger subscriber when ids are the same', () => {
    useStyleStore.getState().setDifferingBreakpoints(['mobile'])
    const listener = vi.fn()
    const unsub = useStyleStore.subscribe(listener)
    listener.mockClear()

    useStyleStore.getState().setDifferingBreakpoints(['mobile'])
    expect(listener).not.toHaveBeenCalled()

    unsub()
  })

  it('triggers subscriber when ids change', () => {
    useStyleStore.getState().setDifferingBreakpoints(['mobile'])
    const listener = vi.fn()
    const unsub = useStyleStore.subscribe(listener)
    listener.mockClear()

    useStyleStore.getState().setDifferingBreakpoints(['mobile', 'tablet'])
    expect(listener).toHaveBeenCalledTimes(1)

    unsub()
  })

  it('clears to empty array', () => {
    useStyleStore.getState().setDifferingBreakpoints(['mobile'])
    useStyleStore.getState().setDifferingBreakpoints([])
    expect(useStyleStore.getState().differingBreakpoints).toEqual([])
  })
})

describe('setDifferingProperties', () => {
  it('updates differingProperties and coalesces identical sets', () => {
    useStyleStore.getState().setDifferingProperties(['width', 'color'])
    expect(useStyleStore.getState().differingProperties).toEqual(['width', 'color'])
    const listener = vi.fn()
    const unsub = useStyleStore.subscribe(listener)
    listener.mockClear()
    useStyleStore.getState().setDifferingProperties(['color', 'width'])
    expect(listener).not.toHaveBeenCalled()
    useStyleStore.getState().setDifferingProperties(['width'])
    expect(listener).toHaveBeenCalledTimes(1)
    unsub()
  })
})
