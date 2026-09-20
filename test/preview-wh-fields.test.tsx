// W/H numeric fields on the preview toolbar (#216). Mounts PreviewPane —
// the seam the user sees — mirroring the harness in
// responsive-indicator-buttons.test.tsx.

import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import PreviewPane from '../src/panels/PreviewPane.jsx'
import { setHost } from '../src/style-panel/lib/host.ts'
import { AppModeContext } from '../src/shortcuts/appModeContext.ts'
import { DEFAULT_BREAKPOINTS } from '../shared/breakpoints.mjs'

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
          device={props.device ?? 'desktop'}
          onDevice={props.onDevice ?? (() => {})}
          breakpoints={DEFAULT_BREAKPOINTS}
          onBreakpointsChange={() => {}}
          {...props}
        />
      </AppModeContext.Provider>,
    )
    await settle(50)
  })
}

function fieldInput(host: HTMLDivElement, label: 'Width' | 'Height') {
  return host.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement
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
    ;(window as any).avb = new Proxy(
      { platform: 'darwin' },
      {
        get: (t, p) => (p in t
          ? (t as any)[p]
          : typeof p === 'string' && p.startsWith('on')
            ? () => () => {}
            : async () => null),
      },
    )
    setHost({ differingBreakpoints: [] })
  })

  afterEach(() => {
    root.unmount()
    host.remove()
    setHost({ differingBreakpoints: [] })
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
    await mount(host, root, { device: 'canvas' })
    expect(fieldInput(host, 'Width'), 'no width field in canvas view').toBeFalsy()
    expect(fieldInput(host, 'Height'), 'no height field in canvas view').toBeFalsy()
  })

  test('typing a positive integer into W resizes the frame live and switches device to custom', async () => {
    let device = 'desktop'
    const onDevice = (d: string) => { device = d }
    await mount(host, root, { onDevice })
    const w = fieldInput(host, 'Width')
    await act(async () => {
      setValue(w, '600')
      await settle(0)
    })
    const frame = host.querySelector('.frame-sized') as HTMLElement
    expect(frame.style.width).toBe('600px')
    expect(device, 'typing a width claims custom, like the drag handle').toBe('custom')
  })

  test('typing a positive integer into H resizes the frame height live', async () => {
    await mount(host, root)
    const h = fieldInput(host, 'Height')
    await act(async () => {
      setValue(h, '400')
      await settle(0)
    })
    const frame = host.querySelector('.frame-sized') as HTMLElement
    expect(frame.style.height).toBe('400px')
  })

  test('leaving W blank preserves auto/fill behavior', async () => {
    await mount(host, root)
    const w = fieldInput(host, 'Width')
    await act(async () => {
      setValue(w, '600')
      await settle(0)
    })
    await act(async () => {
      setValue(w, '')
      await settle(0)
    })
    const frame = host.querySelector('.frame-sized') as HTMLElement
    expect(frame.className).toContain('full')
    expect(w.value).toBe('')
  })

  test.each(['abc', '0', '-5', '3.5'])('invalid input %s is rejected, not committed', async (bad) => {
    await mount(host, root)
    const w = fieldInput(host, 'Width')
    await act(async () => {
      setValue(w, '500')
      await settle(0)
    })
    await act(async () => {
      setValue(w, bad)
      await settle(0)
    })
    const frame = host.querySelector('.frame-sized') as HTMLElement
    // Still showing the last committed value — the bad input never took.
    expect(frame.style.width).toBe('500px')
  })

  test('dragging the resize handle updates the W/H fields live (two-way sync)', async () => {
    await mount(host, root)
    const handle = host.querySelector('.rz-e') as HTMLElement
    const frame = host.querySelector('.frame-sized') as HTMLElement
    Object.defineProperty(frame, 'offsetWidth', { value: 500, configurable: true })
    const wrap = host.querySelector('.preview-frame-wrap') as HTMLElement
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
    let device = 'desktop'
    const onDevice = (d: string) => { device = d }
    await mount(host, root, { device, onDevice })
    const w = fieldInput(host, 'Width')
    await act(async () => {
      setValue(w, '600')
      await settle(0)
    })
    expect(device).toBe('custom')

    // Re-mount with device now 'tablet', as App would after onDevice fires
    // for a button click — the effect that clears customW keys off `device`.
    await mount(host, root, { device: 'tablet', onDevice })
    const frame = host.querySelector('.frame-sized') as HTMLElement
    const tabletWidth = DEFAULT_BREAKPOINTS.find((bp) => bp.id === 'tablet')!.maxWidth
    expect(frame.style.width).toBe(`${tabletWidth}px`)
  })
})
