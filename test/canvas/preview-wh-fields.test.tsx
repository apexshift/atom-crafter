// W/H numeric fields on the preview toolbar (#216). Mounts PreviewPane —
// the seam the user sees — mirroring the harness in
// responsive-indicator-buttons.test.tsx.

import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { vi } from 'vitest'
import PreviewPane, { MIN_PREVIEW_WIDTH, WIDTH_TYPING_DEBOUNCE_MS } from '../../electron-renderer/app/canvas/PreviewPane.jsx'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import { AppModeContext } from '../../electron-renderer/app/shortcuts/appModeContext.ts'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { bp } from '../helpers/breakpoints'
import type { ActiveBreakpoint } from '../../electron-renderer/app/canvas/activeBreakpoint.ts'

function makeBridgeProxy() {
  const base: Record<string, unknown> = { platform: 'darwin' };
  return new Proxy(base, {
    get(t, p) {
      if (typeof p === 'string') {
        if (p in t) return t[p];
        if (p.startsWith('on')) return () => () => {};
      }
      return async () => null;
    },
  });
}

// A typed width applies once the keystrokes pause.
const WIDTH_WAIT = WIDTH_TYPING_DEBOUNCE_MS + 60
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

function mount(host: HTMLDivElement, root: Root, props: Partial<React.ComponentProps<typeof PreviewPane>> = {}) {
  return act(async () => {
    root.render(
      <AppModeContext.Provider value={{ preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false }}>
        <PreviewPane
          spacingHover={null}
          devUrl="http://localhost:4321"
          devStatus="on"
          devLog={[]}
          devDiag={null}
          pathScope=""
          route="/"
          refreshKey={0}
          crumbs={[]}
          onCrumb={() => {}}
          onRefresh={() => {}}
          onRestart={() => {}}
          selPath={null}
          navHoverPath={null}
          overlayInfo={null}
          onSelectPath={() => {}}
          onOpenPath={() => {}}
          onSelectedClasses={() => {}}
          onRenderedPaths={() => {}}
          onNodeStates={() => {}}
          onNodeClasses={() => {}}
          focusPath={null}
          focusOcc={null}
          focusWhole={false}
          activeBreakpoint={props.activeBreakpoint ?? bp('desktop')}
          onActiveBreakpointChange={props.onActiveBreakpointChange ?? (() => {})}
          breakpoints={DEFAULT_BREAKPOINTS}
          onBreakpointsChange={() => {}}
          onBreakpointSetBase={() => {}}
          onBreakpointPause={() => {}}
          onBreakpointDelete={() => {}}
          {...props}
        />
      </AppModeContext.Provider>,
    )
    await settle(50)
  })
}

function fieldInput(host: HTMLDivElement, label: 'Width' | 'Height'): HTMLInputElement {
  const el = host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!el) throw new Error(`${label} field not found`);
  return el;
}

function setValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('preview toolbar — W/H numeric fields', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    vi.stubGlobal('bridge', makeBridgeProxy())
    useStyleStore.getState().setDifferingBreakpoints([])
  })

  afterEach(() => {
    root.unmount()
    host.remove()
    useStyleStore.getState().setDifferingBreakpoints([])
  })

  test('W and H fields render in the PreviewPane toolbar, blank by default', async () => {
    await mount(host, root)
    const w = fieldInput(host, 'Width')
    const h = fieldInput(host, 'Height')
    expect(w, 'width field renders').toBeTruthy()
    expect(h, 'height field renders').toBeTruthy()
    expect(w.value).toBe('')
    expect(h.value).toBe('')
  })

  test('the W/H cluster does not render in canvas ("All") view', async () => {
    await mount(host, root, { activeBreakpoint: 'canvas' })
    expect(host.querySelector('input[aria-label="Width"]'), 'no width field in canvas view').toBeFalsy()
    expect(host.querySelector('input[aria-label="Height"]'), 'no height field in canvas view').toBeFalsy()
  })

  test('typing a positive integer into W resizes the frame live and switches the active breakpoint to custom', async () => {
    let activeBreakpoint = 'desktop'
    const onActiveBreakpointChange = (d: string) => { activeBreakpoint = d }
    await mount(host, root, { onActiveBreakpointChange })
    const w = fieldInput(host, 'Width')
    await act(async () => {
      setValue(w, '600')
      await settle(WIDTH_WAIT)
    })
    const frame = host.querySelector<HTMLElement>('.frame-sized')!
    expect(frame.style.width).toBe('600px')
    expect(activeBreakpoint, 'typing a width claims custom, like the drag handle').toBe('custom')
  })

  test('a typed width waits for a pause instead of applying on every keystroke', async () => {
    await mount(host, root)
    const w = fieldInput(host, 'Width')
    const frame = () => host.querySelector<HTMLElement>('.frame-sized')!
    await act(async () => { setValue(w, '1'); await settle(0) })
    await act(async () => { setValue(w, '14'); await settle(0) })
    await act(async () => { setValue(w, '144'); await settle(0) })
    expect(frame().style.width, 'nothing applied mid-typing').not.toMatch(/^(1|14|144)px$/)
    expect(w.value, 'the field still shows what was typed').toBe('144')
    await act(async () => { await settle(WIDTH_WAIT) })
    expect(frame().style.width).toBe(`${Math.max(144, MIN_PREVIEW_WIDTH)}px`)
  })

  test('Enter applies a typed width immediately', async () => {
    await mount(host, root)
    const w = fieldInput(host, 'Width')
    await act(async () => {
      setValue(w, '700')
      w.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await settle(0)
    })
    expect((host.querySelector<HTMLElement>('.frame-sized')!).style.width).toBe('700px')
  })

  test('a typed width below the minimum is clamped up, and the field shows the clamp', async () => {
    await mount(host, root)
    const w = fieldInput(host, 'Width')
    await act(async () => { setValue(w, '100'); await settle(WIDTH_WAIT) })
    expect((host.querySelector<HTMLElement>('.frame-sized')!).style.width).toBe(`${MIN_PREVIEW_WIDTH}px`)
    expect(w.value).toBe(String(MIN_PREVIEW_WIDTH))
    await act(async () => { setValue(w, '50'); await settle(WIDTH_WAIT) })
    expect(w.value, 'still clamped when the width did not change').toBe(String(MIN_PREVIEW_WIDTH))
  })

  test('typing a positive integer into H resizes the frame height live', async () => {
    await mount(host, root)
    const h = fieldInput(host, 'Height')
    await act(async () => {
      setValue(h, '400')
      await settle(0)
    })
    const frame = host.querySelector<HTMLElement>('.frame-sized')!
    expect(frame.style.height).toBe('400px')
  })

  test('leaving W blank preserves auto/fill behavior', async () => {
    await mount(host, root)
    const w = fieldInput(host, 'Width')
    await act(async () => {
      setValue(w, '600')
      await settle(WIDTH_WAIT)
    })
    await act(async () => {
      setValue(w, '')
      await settle(WIDTH_WAIT)
    })
    const frame = host.querySelector<HTMLElement>('.frame-sized')!
    expect(frame.className).toContain('full')
    expect(w.value).toBe('')
  })

  test.each(['abc', '0', '-5', '3.5'])('invalid input %s is rejected, not committed', async (bad) => {
    await mount(host, root)
    const w = fieldInput(host, 'Width')
    await act(async () => {
      setValue(w, '500')
      await settle(WIDTH_WAIT)
    })
    await act(async () => {
      setValue(w, bad)
      await settle(WIDTH_WAIT)
    })
    const frame = host.querySelector<HTMLElement>('.frame-sized')!
    // Still showing the last committed value — the bad input never took.
    expect(frame.style.width).toBe('500px')
  })

  test('dragging the resize handle updates the W/H fields live (two-way sync)', async () => {
    await mount(host, root)
    const handle = host.querySelector<HTMLElement>('.rz-e')!
    const frame = host.querySelector<HTMLElement>('.frame-sized')!
    Object.defineProperty(frame, 'offsetWidth', { value: 500, configurable: true })
    const wrap = host.querySelector<HTMLElement>('.preview-frame-wrap')!
    Object.defineProperty(wrap, 'clientWidth', { value: 2000, configurable: true })

    await act(async () => {
      handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 }))
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: 50, clientY: 0 }))
      await settle(0)
    })

    const w = fieldInput(host, 'Width')
    expect(w.value).toBe(String(500 + 2 * 50))

    await act(async () => {
      window.dispatchEvent(new PointerEvent('pointerup'))
      await settle(0)
    })
  })

  test('clicking a breakpoint button overrides a custom-typed width', async () => {
    let activeBreakpoint: ActiveBreakpoint = bp('desktop')
    const onActiveBreakpointChange = (d: ActiveBreakpoint) => { activeBreakpoint = d }
    await mount(host, root, { activeBreakpoint, onActiveBreakpointChange })
    const w = fieldInput(host, 'Width')
    await act(async () => {
      setValue(w, '600')
      await settle(WIDTH_WAIT)
    })
    expect(activeBreakpoint).toBe('custom')

    // Re-mount with the active breakpoint now 'tablet', as App would after onActiveBreakpointChange fires
    // for a button click — the effect that clears customW keys off `activeBreakpoint`.
    await mount(host, root, { activeBreakpoint: bp('tablet'), onActiveBreakpointChange })
    const frame = host.querySelector<HTMLElement>('.frame-sized')!
    const tabletWidth = DEFAULT_BREAKPOINTS.find((bp) => bp.id === 'tablet')!.maxWidth
    expect(frame.style.width).toBe(`${tabletWidth}px`)
  })
})

describe('preview toolbar — width lock (#218)', () => {
  let host: HTMLDivElement
  let root: Root
  let paneW = 1000
  type ROInstance = { cb: (entries: unknown[]) => void }
  const RO: ROInstance[] = []
  beforeEach(() => {
    paneW = 1000
    RO.length = 0
    vi.stubGlobal('ResizeObserver', class {
      cb: (entries: unknown[]) => void;
      constructor(cb: (entries: unknown[]) => void) { this.cb = cb; RO.push(this); }
      observe() {} disconnect() {} unobserve() {}
    })
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => paneW })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    vi.stubGlobal('bridge', makeBridgeProxy())
    useStyleStore.getState().setDifferingBreakpoints([])
  })
  afterEach(() => {
    root.unmount()
    host.remove()
    vi.unstubAllGlobals()
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: undefined })
  })
  const lockBtn = () => host.querySelector<HTMLElement>('.wh-lock')!
  const resize = (w: number) => act(async () => { paneW = w; RO.forEach((r) => r.cb([])); await settle(0) })
  const frameW = () => (host.querySelector<HTMLElement>('.frame-sized')!).style.width
  const click = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); await settle(0) })

  test('clicking W toggles a lock icon on and off', async () => {
    await mount(host, root)
    expect(lockBtn().textContent).toBe('W')
    await click(lockBtn())
    expect(lockBtn().querySelector('svg')).toBeTruthy()
    expect(lockBtn().getAttribute('aria-pressed')).toBe('true')
    expect(fieldInput(host, 'Width').disabled, 'dimmed but still editable').toBe(false)
    expect(fieldInput(host, 'Width').className).toContain('is-locked')
    await click(lockBtn())
    expect(fieldInput(host, 'Width').className).not.toContain('is-locked')
    expect(lockBtn().textContent).toBe('W')
  })

  test('locked width stays fixed across a container resize; unlock restores recompute', async () => {
    await mount(host, root)
    expect(frameW()).toBe('1000px')
    await click(lockBtn())
    await resize(600)
    expect(frameW()).toBe('1000px')
    await click(lockBtn())
    expect(frameW()).toBe('600px')
  })

  test('zoom keeps recomputing against the locked width', async () => {
    await mount(host, root)
    await click(lockBtn())
    await resize(500)
    const zoom = host.querySelector<HTMLInputElement>('input[aria-label="Zoom"]')!
    expect(zoom.value).toBe(String(Math.round(((500) / 1000) * 100)))
  })

  test('a breakpoint-button click still overrides the width while locked', async () => {
    await mount(host, root, { activeBreakpoint: bp('desktop') })
    await click(lockBtn())
    await mount(host, root, { activeBreakpoint: bp('tablet') })
    expect(frameW()).toBe('991px') // tablet's breakpoint width, not the locked 1000
  })

  test('the lock persists across breakpoint clicks and only freezes the fill (largest) breakpoint', async () => {
    await mount(host, root, { activeBreakpoint: bp('desktop') })
    await click(lockBtn())
    await mount(host, root, { activeBreakpoint: bp('tablet') })
    expect(lockBtn().getAttribute('aria-pressed')).toBe('true')
    await resize(600)
    expect(frameW()).toBe('991px')
    await mount(host, root, { activeBreakpoint: bp('desktop') })
    expect(lockBtn().getAttribute('aria-pressed')).toBe('true')
    expect(frameW()).toBe('1000px')
  })

  test('a typed 1920 lock survives a breakpoint round-trip, zoom included', async () => {
    await mount(host, root, { activeBreakpoint: bp('desktop') })
    const w = fieldInput(host, 'Width')
    await act(async () => { setValue(w, '1920'); await settle(WIDTH_WAIT) })
    const zoom = () => (host.querySelector<HTMLInputElement>('input[aria-label="Zoom"]')!).value
    expect(zoom()).toBe(String(Math.round(((1000) / 1920) * 100)))
    await click(lockBtn())
    await mount(host, root, { activeBreakpoint: bp('tablet') })
    expect(frameW()).toBe('991px')
    await mount(host, root, { activeBreakpoint: bp('desktop') })
    expect(frameW()).toBe('1920px')
    expect(fieldInput(host, 'Width').value).toBe('1920')
    expect(zoom()).toBe(String(Math.round(((1000) / 1920) * 100)))
  })

  test('the W field always shows the active preview width', async () => {
    await mount(host, root, { activeBreakpoint: bp('desktop') })
    expect(fieldInput(host, 'Width').value).toBe('1000')
    await resize(800)
    expect(fieldInput(host, 'Width').value).toBe('800')
    await mount(host, root, { activeBreakpoint: bp('tablet') })
    expect(fieldInput(host, 'Width').value).toBe('991')
  })

  test('retyping the width while locked moves the lock to the new value', async () => {
    await mount(host, root, { activeBreakpoint: bp('desktop') })
    await click(lockBtn())
    await act(async () => { setValue(fieldInput(host, 'Width'), '1440'); await settle(WIDTH_WAIT) })
    await mount(host, root, { activeBreakpoint: bp('tablet') })
    await mount(host, root, { activeBreakpoint: bp('desktop') })
    expect(frameW()).toBe('1440px')
  })

  test('lock does not survive a remount', async () => {
    await mount(host, root)
    await click(lockBtn())
    root.unmount()
    root = createRoot(host)
    await mount(host, root)
    expect(lockBtn().textContent).toBe('W')
  })
})

describe('preview toolbar — "-" hard reset', () => {
  let host: HTMLDivElement
  let root: Root
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1000 })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    vi.stubGlobal('bridge', makeBridgeProxy())
    useStyleStore.getState().setDifferingBreakpoints([])
  })
  afterEach(() => {
    root.unmount()
    host.remove()
    vi.unstubAllGlobals()
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: undefined })
  })
  const minus = (el: HTMLElement) => act(async () => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true, cancelable: true }))
    await settle(0)
  })
  const frame = () => host.querySelector<HTMLElement>('.frame-sized')!

  test('- in W clears the typed width and the lock', async () => {
    await mount(host, root)
    await act(async () => { setValue(fieldInput(host, 'Width'), '1920'); await settle(WIDTH_WAIT) })
    ;(host.querySelector<HTMLElement>('.wh-lock')!).click()
    await minus(fieldInput(host, 'Width'))
    expect(frame().style.width).toBe('1000px')
    expect(fieldInput(host, 'Width').className).not.toContain('is-locked')
    expect(host.querySelector('.wh-lock')!.getAttribute('aria-pressed')).toBe('false')
  })

  test('- in H clears the height', async () => {
    await mount(host, root)
    await act(async () => { setValue(fieldInput(host, 'Height'), '400'); await settle(0) })
    await minus(fieldInput(host, 'Height'))
    expect(frame().style.height).toBe('')
    expect(fieldInput(host, 'Height').value).toBe('')
  })

  test('- in % resets width and height, so zoom returns to 100', async () => {
    await mount(host, root)
    await act(async () => { setValue(fieldInput(host, 'Width'), '1920'); await settle(WIDTH_WAIT) })
    await act(async () => { setValue(fieldInput(host, 'Height'), '1200'); await settle(0) })
    const zoom = host.querySelector<HTMLInputElement>('input[aria-label="Zoom"]')!
    expect(zoom.value).not.toBe('100')
    await minus(zoom)
    expect(zoom.value).toBe('100')
    expect(frame().style.height).toBe('')
  })
})
