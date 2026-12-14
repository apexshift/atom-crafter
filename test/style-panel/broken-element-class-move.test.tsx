// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { HostNode, UndoCommand } from '../../electron-renderer/features/style-panel/lib/host.ts'
import type { ElementSheetCommit } from '../../engine/page/elementClasses.ts'
import { CSS_LAYER_ORDER_LINE } from '../../shared/cssLayers'

const MAIN = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 }
const ELEMENTS = { rel: 'src/styles/elements.css', name: 'elements.css', path: '/p/src/styles/elements.css', size: 10 }
const MAIN_CSS = `${CSS_LAYER_ORDER_LINE}\n\n@layer ac.shared {\n  .card {\n    font-size: 16px;\n  }\n}\n`
const ELEMENTS_CSS = '.ace-k3f9q28b {\n  color: blue;\n}\n\n.ace-8oo2erj2 {\n  color: red;\n}\n'

let disk: Record<string, string>
let commits: ElementSheetCommit[]
let rows: UndoCommand[]
let toasts: string[]
let host: HTMLDivElement
let root: Root
let EmbedEditor: typeof import('../../electron-renderer/features/style-panel/EmbedEditor.tsx').default
let useStyleStore: typeof import('../../electron-renderer/features/style-panel/useStyleStore.ts').useStyleStore

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function until(pred: () => boolean, label: () => string) {
  const start = Date.now()
  while (!pred()) {
    if (Date.now() - start > 4000) throw new Error(label())
    await act(async () => { await wait(40) })
  }
}

async function alignCenter() {
  await until(() => [...host.querySelectorAll('.section-block-title')].some((el) => el.textContent === 'Typography'), () => 'typography section did not mount')
  const title = [...host.querySelectorAll('.section-block-title')].find((el) => el.textContent === 'Typography')
  await act(async () => { title?.closest('button')?.click() })
  const center = () => host.querySelector<HTMLElement>('[aria-label="Text align"] [aria-label="Center"]')
  await until(() => center() != null, () => 'text align did not open')
  await act(async () => { center()?.click() })
}

async function pick(label: string) {
  const chip = () => [...host.querySelectorAll<HTMLButtonElement>('.embed-editor_selector-chip')].find((el) => el.textContent === label)
  await until(() => chip() != null, () => `no ${label} chip`)
  await act(async () => { chip()?.click() })
}

async function show(classes: string) {
  const nodes: HostNode[] = [{ id: 'n1', kind: 'element', name: 'h1', props: { class: { type: 'string', value: classes } } }]
  useStyleStore.getState().setHostData({ projectPath: '/p', nodes, selectedId: 'n1', files: [MAIN, ELEMENTS], astroFiles: [], renderedClasses: [], historyTick: 0 })
  useStyleStore.getState().setHostCallbacks({
    pathOf: () => '0.1',
    commitElementSheet: (commit) => { commits.push(commit) },
    recordUndo: (row) => { rows.push(row) },
    notify: (message) => { toasts.push(message) },
  })
  await act(async () => { root.render(<EmbedEditor />) })
}

beforeEach(async () => {
  disk = { [MAIN.path]: MAIN_CSS, [ELEMENTS.path]: ELEMENTS_CSS }
  commits = []
  rows = []
  toasts = []
  vi.resetModules()
  EmbedEditor = (await import('../../electron-renderer/features/style-panel/EmbedEditor.tsx')).default
  useStyleStore = (await import('../../electron-renderer/features/style-panel/useStyleStore.ts')).useStyleStore
  ;(await import('../../electron-renderer/features/style-panel/useStyleViewStore.ts')).useStyleViewStore.getState()._setView('tokens')
  vi.stubGlobal('bridge', {
    platform: 'darwin',
    onMenu: () => () => {},
    listStyleFiles: async () => ({ files: [MAIN, ELEMENTS] }),
    listAstroStyleFiles: async () => ({ files: [] }),
    listAssets: async () => ({ entries: [] }),
    readStyleFile: async (path: string) => {
      const css = disk[path]
      if (css === undefined) throw new Error(`ENOENT ${path}`)
      return { css }
    },
    writeStyleFile: async ({ filePath, css }: { filePath: string; css: string }) => {
      disk[filePath] = css
      return { ok: true }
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
  useStyleStore.getState().setHostData({ projectPath: null, nodes: [], selectedId: null, files: [], astroFiles: [], historyTick: 0 })
  useStyleStore.getState().setHostCallbacks({ pathOf: null, commitElementSheet: null, recordUndo: null, notify: null })
})

const MOVED_MAIN_CSS = `${CSS_LAYER_ORDER_LINE}\n\n@layer ac.shared {\n  .card {\n    font-size: 16px;\n  }\n\n  .ace-8oo2erj2 {\n    color: red;\n  }\n}\n`
const KEPT_ELEMENTS_CSS = '.ace-k3f9q28b {\n  color: blue;\n}\n'

describe('a hand-broken element class', () => {
  test('moves into ac.shared on the next style write as one undo step, with a notice', async () => {
    await show('card')
    await pick('.card')
    await alignCenter()
    await until(() => rows.length === 2, () => `rows: ${rows.map((row) => row.label).join(', ')}`)
    expect(rows.map((row) => row.label)).toEqual(['Move .ace-8oo2erj2 to shared styles', 'Edit styles (src/styles/main.css)'])
    expect(disk[ELEMENTS.path]).toBe(KEPT_ELEMENTS_CSS)
    expect(disk[MAIN.path]).toMatch(/\.card \{\s*text-align: center;/)
    expect(toasts).toHaveLength(1)
    expect(toasts[0]).toContain('.ace-8oo2erj2')
    await act(async () => { await rows[1]?.undo() })
    expect(disk[MAIN.path]).toBe(MOVED_MAIN_CSS)
    expect(disk[ELEMENTS.path]).toBe(KEPT_ELEMENTS_CSS)
    await act(async () => { await rows[0]?.undo() })
    expect(disk[MAIN.path]).toBe(MAIN_CSS)
    expect(disk[ELEMENTS.path]).toBe(ELEMENTS_CSS)
    await act(async () => { await rows[0]?.redo() })
    expect(disk[MAIN.path]).toBe(MOVED_MAIN_CSS)
    expect(disk[ELEMENTS.path]).toBe(KEPT_ELEMENTS_CSS)
  })

  test('a write with no broken class in the element stylesheet moves nothing', async () => {
    disk[ELEMENTS.path] = KEPT_ELEMENTS_CSS
    await show('card')
    await pick('.card')
    await alignCenter()
    await until(() => rows.length > 0, () => 'no undo row')
    expect(rows.map((row) => row.label)).toEqual(['Edit styles (src/styles/main.css)'])
    expect(toasts).toEqual([])
    expect(disk[ELEMENTS.path]).toBe(KEPT_ELEMENTS_CSS)
    expect(disk[MAIN.path]).not.toContain('ace-')
  })

  test('an edit on the element that carries it writes the shared stylesheet', async () => {
    await show('ace-8oo2erj2')
    await pick('.ace-8oo2erj2')
    await alignCenter()
    await until(() => rows.length === 2, () => `rows: ${rows.map((row) => row.label).join(', ')}`)
    expect(rows.map((row) => row.label)).toEqual(['Move .ace-8oo2erj2 to shared styles', 'Edit styles (src/styles/main.css)'])
    expect(disk[MAIN.path]).toMatch(/\.ace-8oo2erj2 \{\s*text-align: center;/)
    expect(disk[ELEMENTS.path]).toBe(KEPT_ELEMENTS_CSS)
    expect(commits).toEqual([])
  })
})
