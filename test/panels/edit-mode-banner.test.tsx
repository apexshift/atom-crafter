// @vitest-environment jsdom
// Canvas inline edit: the toolbar edit-mode banner and its stale-path guard
// (#663). Mounts PreviewPane — the harness from preview-wh-fields.test.tsx —
// and plays the preload's text-edit messages at it.

import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { vi } from 'vitest'
import PreviewPane from '../../electron-renderer/app/canvas/PreviewPane.jsx'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import { AppModeContext } from '../../electron-renderer/app/shortcuts/appModeContext.ts'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { bp } from '../helpers/breakpoints'

const HINT = 'Enter to save · Esc to cancel'
// The canvas label source: node "0" is an <h1>.
const overlayInfo = (p: string) => (p === '0' ? { label: 'h1', kind: 'element', tag: 'h1', nodeKind: 'element' } : null)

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

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))
type Props = Partial<React.ComponentProps<typeof PreviewPane>>

function render(root: Root, props: Props = {}) {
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
          activeBreakpoint={bp("desktop")}
          onActiveBreakpointChange={() => {}}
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

describe('preview toolbar — inline edit-mode banner', () => {
  let host: HTMLDivElement
  let root: Root

  // A message as the canvas frame's preload sends it.
  const fromCanvas = (data: Record<string, unknown>) =>
    act(async () => {
      const frame = host.querySelector('iframe')
      if (!frame?.contentWindow) throw new Error('canvas iframe not found')
      window.dispatchEvent(new MessageEvent('message', { data, source: frame.contentWindow }))
    })
  const banner = () => host.querySelector('.edit-mode-banner') ?? undefined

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

  test('names the node being edited, as its canvas label does', async () => {
    await render(root, { overlayInfo })
    await fromCanvas({ type: 'atom:text-edit-start', path: '0' })
    expect(banner()?.getAttribute('role')).toBe('status')
    expect(banner()?.textContent).toBe(`h1: editing — ${HINT}`)
    // Same icon as the overlay label, for visual parity.
    expect(banner()?.querySelector('svg')).not.toBeNull()
  })

  test('a node it cannot name still gets the plain banner', async () => {
    await render(root)
    await fromCanvas({ type: 'atom:text-edit-start', path: '9' })
    expect(banner()?.textContent).toBe(`Editing — ${HINT}`)
  })

  test('sits inside the toolbar, never over the canvas', async () => {
    await render(root)
    await fromCanvas({ type: 'atom:text-edit-start', path: '0' })
    expect(banner()?.closest('.preview-toolbar')).not.toBeNull()
  })

  test('a canvas reload mid-edit clears the banner', async () => {
    await render(root)
    await fromCanvas({ type: 'atom:text-edit-start', path: '0' })
    await render(root, { refreshKey: 1 })
    expect(banner()).toBeUndefined()
  })

  test('no banner when nothing is being edited', async () => {
    await render(root)
    expect(banner()).toBeUndefined()
  })

  test('appears on edit start and goes on commit', async () => {
    const onTextEditCommit = vi.fn()
    await render(root, { onTextEditCommit })
    await fromCanvas({ type: 'atom:text-edit-start', path: '0' })
    expect(banner()).toBeDefined()
    await fromCanvas({ type: 'atom:text-edit-commit', path: '0', innerHTML: 'Hi' })
    expect(banner()).toBeUndefined()
    expect(onTextEditCommit).toHaveBeenCalledWith('0', 'Hi')
  })

  test('goes on cancel', async () => {
    await render(root)
    await fromCanvas({ type: 'atom:text-edit-start', path: '0' })
    await fromCanvas({ type: 'atom:text-edit-cancel', path: '0' })
    expect(banner()).toBeUndefined()
  })

  test('undo sits at the left, before the breadcrumbs, still as title-bar buttons, with a divider between', async () => {
    await render(root)
    const toolbar = host.querySelector('.preview-toolbar')!
    const lead = toolbar.firstElementChild!
    const undo = toolbar.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')!
    const redo = toolbar.querySelector<HTMLButtonElement>('button[aria-label="Redo"]')!
    const history = toolbar.querySelector<HTMLButtonElement>('button[aria-label="Undo history"]')!
    const divider = lead.querySelector('.titlebar-divider')!
    const crumbs = toolbar.querySelector('.crumbs')!
    expect(lead.contains(undo)).toBe(true)
    for (const button of [undo, redo, history]) {
      expect(button.classList.contains('titlebar-btn')).toBe(true)
      expect(button.compareDocumentPosition(crumbs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(history.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(divider.compareDocumentPosition(crumbs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  test('during inline editing the banner starts after undo, the crumbs stay under it, and undo still runs', async () => {
    const undo = vi.fn(async () => {})
    await render(root, {
      history: {
        steps: { past: ['Insert div'], future: [] },
        undo,
        redo: async () => {},
        goTo: async () => {},
      },
    })
    await fromCanvas({ type: 'atom:text-edit-start', path: '0' })
    const toolbar = host.querySelector('.preview-toolbar')!
    const undoButton = toolbar.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')!
    const redoButton = toolbar.querySelector<HTMLButtonElement>('button[aria-label="Redo"]')!
    const historyButton = toolbar.querySelector<HTMLButtonElement>('button[aria-label="Undo history"]')!
    const bannerEl = banner()!
    const crumbs = toolbar.querySelector('.crumbs')!
    expect(toolbar.classList.contains('editing')).toBe(true)
    expect(undoButton.compareDocumentPosition(bannerEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(bannerEl.compareDocumentPosition(crumbs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(bannerEl.contains(undoButton)).toBe(false)
    expect(undoButton.disabled).toBe(false)
    expect(redoButton.disabled).toBe(true)
    expect(historyButton.disabled).toBe(false)
    await act(async () => undoButton.click())
    expect(undo).toHaveBeenCalledTimes(1)
  })

  test('switching pages mid-edit clears the banner and drops the late commit', async () => {
    const onTextEditCommit = vi.fn()
    await render(root, { onTextEditCommit })
    await fromCanvas({ type: 'atom:text-edit-start', path: '0' })
    await render(root, { onTextEditCommit, route: '/about' })
    expect(banner()).toBeUndefined()
    // The old page's blur-commit arrives after the switch: path "0" now names
    // a different node, so it must not be written.
    await fromCanvas({ type: 'atom:text-edit-commit', path: '0', innerHTML: 'Hi' })
    expect(onTextEditCommit).not.toHaveBeenCalled()
  })
});
