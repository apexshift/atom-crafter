// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { EditorView } from '@codemirror/view'
import EmbedEditor from '../../electron-renderer/features/style-panel/EmbedEditor.tsx'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import { useStyleViewStore } from '../../electron-renderer/features/style-panel/useStyleViewStore.ts'
import { useUndoStack } from '../../electron-renderer/features/pages/useUndoStack.ts'
import type { HostNode } from '../../electron-renderer/features/style-panel/lib/host.ts'
import type { UndoCommand } from '../../engine/page/history.ts'

const ELEMENT = {
  rel: 'src/styles/elements.css',
  name: 'elements.css',
  path: '/p/src/styles/elements.css',
  size: 40,
}
const SURFACE = {
  rel: 'src/styles/verify.css',
  name: 'verify.css',
  path: '/p/src/styles/verify.css',
  size: 40,
}
const NODES: HostNode[] = [
  { id: 'n1', kind: 'element', name: 'h1', props: { class: { type: 'string', value: 'hero-title' } } },
]
const ELEMENT_BEFORE = '.hero-title {\n  color: red;\n}\n'
const SURFACE_BEFORE = 'html {\n  color: #111;\n}\n'

const files: Record<string, string> = {
  [ELEMENT.path]: ELEMENT_BEFORE,
  [SURFACE.path]: SURFACE_BEFORE,
}

let host: HTMLDivElement
let root: Root
const latest: {
  undo: () => Promise<void>
  redo: () => Promise<void>
} = {
  undo: async () => {},
  redo: async () => {},
}

function Harness() {
  const stack = useUndoStack({
    onStep: () => {
      useStyleStore.getState().setHostData({ historyTick: useStyleStore.getState().historyTick + 1 })
    },
    showToast: () => {},
  })
  latest.undo = stack.undo
  latest.redo = stack.redo
  useStyleStore.getState().setHostCallbacks({
    recordUndo: (cmd: UndoCommand) => stack.record(cmd),
    pathOf: () => '0',
  })
  return <EmbedEditor />
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function until(pred: () => boolean, label: string | (() => string)) {
  const start = Date.now()
  while (!pred()) {
    if (Date.now() - start > 4000) throw new Error(typeof label === 'function' ? label() : label)
    await act(async () => { await wait(40) })
  }
}

beforeEach(() => {
  files[ELEMENT.path] = ELEMENT_BEFORE
  files[SURFACE.path] = SURFACE_BEFORE
  useStyleViewStore.getState()._setView('tokens')
  useStyleStore.getState().setHostData({
    projectPath: '/p',
    nodes: NODES,
    selectedId: 'n1',
    files: [ELEMENT, SURFACE],
    astroFiles: [],
    renderedClasses: [],
    historyTick: 0,
  })
  vi.stubGlobal('bridge', {
    platform: 'darwin',
    onMenu: () => () => {},
    listStyleFiles: async () => ({ files: [ELEMENT, SURFACE] }),
    listAstroStyleFiles: async () => ({ files: [] }),
    listAssets: async () => ({ entries: [] }),
    readStyleFile: async (path: string) => ({ css: files[path] ?? '' }),
    writeStyleFile: async (payload: { filePath: string; css: string }) => {
      files[payload.filePath] = payload.css
      return { ok: true, digest: 'a'.repeat(64) }
    },
  })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  useStyleStore.getState().setHostData({
    projectPath: null,
    nodes: [],
    selectedId: null,
    files: [],
    astroFiles: [],
    historyTick: 0,
  })
  useStyleStore.getState().setHostCallbacks({ recordUndo: null, pathOf: null })
})

describe('raw CSS undo after a broken element class moves', () => {
  test('one undo restores the element sheet and the surface sheet', async () => {
    await act(async () => { root.render(<Harness />) })
    await until(
      () => [...host.querySelectorAll('button')].some((el) => el.textContent?.trim() === '.hero-title'),
      'hero-title chip did not appear',
    )
    await act(async () => {
      ;[...host.querySelectorAll('button')].find((el) => el.textContent?.trim() === '.hero-title')?.click()
    })
    await until(() => {
      useStyleViewStore.getState().requestView?.('css')
      const content = host.querySelector('[aria-label^="CSS for"] .cm-content')
      return content instanceof HTMLElement && content.textContent?.includes('color') === true
    }, 'raw CSS editor did not show the rule')
    const content = host.querySelector('[aria-label^="CSS for"] .cm-content')
    if (!(content instanceof HTMLElement)) throw new Error('raw CSS editor missing')
    const view = EditorView.findFromDOM(content)
    if (!view) throw new Error('raw CSS editor missing')
    const edited = view.state.doc.toString().replace('red', 'blue')
    content.focus()
    await act(async () => {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: edited } })
      await wait(40)
    })
    await act(async () => { useStyleViewStore.getState().requestView?.('tokens'); await wait(80) })
    await until(
      () => files[SURFACE.path]?.includes('ac.shared') === true && files[ELEMENT.path]?.includes('hero-title') !== true,
      () => `move did not land: ${files[ELEMENT.path]} || ${files[SURFACE.path]}`,
    )
    await act(async () => { await latest.undo() })
    expect(files[ELEMENT.path]).toBe(ELEMENT_BEFORE)
    expect(files[SURFACE.path]).toBe(SURFACE_BEFORE)
    await act(async () => { await latest.redo() })
    expect(files[ELEMENT.path]?.includes('hero-title')).toBe(false)
    expect(files[SURFACE.path]?.includes('ac.shared')).toBe(true)
    expect(files[SURFACE.path]?.includes('blue')).toBe(true)
  })
})
