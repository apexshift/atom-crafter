// Canvas breakpoint buttons show the magenta overlay when the host says a
// breakpoint differs (#213). Mounts PreviewPane — the seam the user sees.

import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { afterEach, vi } from 'vitest'
import PreviewPane from '../../electron-renderer/app/canvas/PreviewPane.jsx'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import { AppModeContext } from '../../electron-renderer/app/shortcuts/appModeContext.ts'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { bp } from '../helpers/breakpoints'

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

describe('responsive indicator — canvas breakpoint buttons', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    const bridgeBase: Record<string, unknown> = { platform: 'darwin' }
    vi.stubGlobal('bridge', new Proxy(bridgeBase, {
      get: (t, p) => {
        if (typeof p === 'symbol') return undefined
        if (p in t) return t[p]
        if (typeof p === 'string' && p.startsWith('on')) return () => () => {}
        return async () => null
      },
    }))
    useStyleStore.getState().setDifferingBreakpoints([])
  })

  afterEach(() => {
    root.unmount()
    host.remove()
    vi.unstubAllGlobals()
    useStyleStore.getState().setDifferingBreakpoints([])
  })

  test('a magenta overlay appears on a breakpoint button when that id differs', async () => {
    useStyleStore.getState().setDifferingBreakpoints(['tablet'])
    await act(async () => {
      root.render(
        <AppModeContext.Provider value={{ preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false }}>
          <PreviewPane
            spacingHover={null}
            devUrl={null}
            devStatus="idle"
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
            activeBreakpoint={bp("desktop")}
            onActiveBreakpointChange={() => {}}
            breakpoints={DEFAULT_BREAKPOINTS}
            onBreakpointsChange={() => {}}
            onBreakpointSetBase={() => {}}
            onBreakpointPause={() => {}}
            onBreakpointDelete={() => {}}
          />
        </AppModeContext.Provider>,
      )
      await settle(50)
    })

    const dots = host.querySelectorAll('.breakpoint-btns .section-block-dot.is-responsive')
    expect(dots.length, 'exactly one overlay for the tablet button').toBe(1)
    const tabletBtn = [...host.querySelectorAll('.breakpoint-btns button')].find((b) =>
      (b.getAttribute('aria-label') || '').toLowerCase().includes('tablet'),
    )
    expect(tabletBtn, 'the tablet breakpoint button is rendered').toBeTruthy()
    expect(
      tabletBtn!.querySelector('.section-block-dot.is-responsive'),
      'the magenta overlay sits on the tablet button',
    ).toBeTruthy()
  })
})
