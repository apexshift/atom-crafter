// Auto-fit zoom (#217): computeFitZoom on its own, then the mounted transform.
import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import PreviewPane, { computeFitZoom, WIDTH_TYPING_DEBOUNCE_MS } from '../../electron-renderer/app/canvas/PreviewPane.jsx'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import { AppModeContext } from '../../electron-renderer/app/shortcuts/appModeContext.ts'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { bp } from '../helpers/breakpoints'

describe('computeFitZoom', () => {
  test('width-only fit when height is auto', () => {
    expect(computeFitZoom(2000, null, 1000, 500)).toBe(0.5)
  })
  test('width+height takes the tighter ratio', () => {
    expect(computeFitZoom(2000, 2000, 1000, 500)).toBe(0.25)
  })
  test('never magnifies past 100%', () => {
    expect(computeFitZoom(400, 300, 1000, 800)).toBe(1)
  })
  test('degenerate container leaves 100%', () => {
    expect(computeFitZoom(800, 600, 0, 0)).toBe(1)
    expect(computeFitZoom(800, null, 0, 500)).toBe(1)
  })
})

describe('preview frame auto-fit', () => {
  let host: HTMLDivElement
  let root: Root
  const settle = () => new Promise((r) => setTimeout(r, 0))
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1024 })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 768 })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    const bridgeBase: Record<string, unknown> = { platform: 'darwin' };
    vi.stubGlobal('bridge', new Proxy(bridgeBase, {
      get: (t, p) => (typeof p === 'symbol' ? undefined : p in t ? t[p] : typeof p === 'string' && p.startsWith('on') ? () => () => {} : async () => null),
    }))
    useStyleStore.getState().setDifferingBreakpoints([])
  })
  afterEach(() => {
    root.unmount()
    host.remove()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
    Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight')
  })

  test('scales an over-wide frame down, and removes it when it fits again', async () => {
    await act(async () => {
      root.render(
        <AppModeContext.Provider value={{ preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false }}>
          <PreviewPane spacingHover={null} devUrl="http://localhost:4321" devStatus="on" devLog={[]} devDiag={null}
            pathScope="" route="/" refreshKey={0} crumbs={[]} onCrumb={() => {}} onRefresh={() => {}} onRestart={() => {}}
            selPath={null} navHoverPath={null} overlayInfo={null} onSelectPath={() => {}} onOpenPath={() => {}}
            onSelectedClasses={() => {}} onRenderedPaths={() => {}} onNodeStates={() => {}} onNodeClasses={() => {}}
            focusPath={null} focusOcc={null} focusWhole={false} activeBreakpoint={bp("desktop")} onActiveBreakpointChange={() => {}}
            breakpoints={DEFAULT_BREAKPOINTS} onBreakpointsChange={() => {}}
            onBreakpointSetBase={() => {}} onBreakpointPause={() => {}} onBreakpointDelete={() => {}} />
        </AppModeContext.Provider>,
      )
      await settle()
    })
    const w = host.querySelector<HTMLInputElement>('input[aria-label="Width"]')!
    const zoom = host.querySelector<HTMLInputElement>('input[aria-label="Zoom"]')!
    const frame = host.querySelector<HTMLElement>('.frame-sized')!
    const type = async (v: string) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setter.call(w, v)
        w.dispatchEvent(new Event('input', { bubbles: true }))
        // a typed width applies once the keystrokes pause
        await new Promise((r) => setTimeout(r, WIDTH_TYPING_DEBOUNCE_MS + 60))
      })
    }
    expect(zoom.readOnly).toBe(true)
    expect(zoom.value).toBe('100')
    await type('2000') // the whole 1024 pane, no margins → 51%
    expect(zoom.value).toBe('51')
    expect(frame.style.transform).toContain('scale(0.512)')
    await type('600')
    expect(zoom.value).toBe('100')
    expect(frame.style.transform).not.toContain('scale')

    // Height-limited: 600 wide fits, but 1400 tall vs the full 768 → ~55%.
    const h = host.querySelector<HTMLInputElement>('input[aria-label="Height"]')!
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setter.call(h, '1400')
      h.dispatchEvent(new Event('input', { bubbles: true }))
      await settle()
    })
    expect(zoom.value).toBe('55')
    expect(frame.style.transform).toContain('scale(')
  })
})
