// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import EmbedEditor from '../../electron-renderer/features/style-panel/EmbedEditor.tsx'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import { useStyleViewStore } from '../../electron-renderer/features/style-panel/useStyleViewStore.ts'
import type { HostNode, UndoCommand } from '../../electron-renderer/features/style-panel/lib/host.ts'
import type { ElementSheetCommit } from '../../engine/page/elementClasses.ts'

const MAIN = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 }
const ELEMENTS = '/p/src/styles/elements.css'
const MAIN_CSS = '.card {\n  font-size: 16px;\n}\n'

let disk: Record<string, string>
let commits: ElementSheetCommit[]
let rows: UndoCommand[]
let addedClasses: string[]
let host: HTMLDivElement
let root: Root

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function until(pred: () => boolean, label: () => string) {
  const start = Date.now()
  while (!pred()) {
    if (Date.now() - start > 4000) throw new Error(label())
    await act(async () => { await wait(40) })
  }
}

function fontSizeEditor(): HTMLElement | null {
  const input = host.querySelector<HTMLInputElement>('[data-prop="font-size"]')
  return input?.closest('.embed-editor_varconnect')?.querySelector<HTMLElement>('.embed-editor_varconnect-editor') ?? null
}

async function typeFontSize(text: string) {
  await until(() => [...host.querySelectorAll('.section-block-title')].some((el) => el.textContent === 'Typography'), () => 'typography section did not mount')
  const title = [...host.querySelectorAll('.section-block-title')].find((el) => el.textContent === 'Typography')
  await act(async () => { title?.closest('button')?.click() })
  await until(() => fontSizeEditor() != null, () => 'font-size field did not open')
  const editor = fontSizeEditor()
  if (!editor) throw new Error('font-size field missing')
  editor.focus()
  editor.textContent = text
  await act(async () => {
    editor.dispatchEvent(new Event('input', { bubbles: true }))
    await wait(180)
  })
  return editor
}

async function setFontSize(text: string) {
  const editor = await typeFontSize(text)
  await act(async () => { editor.blur() })
}

function show(classes: string) {
  const props: HostNode['props'] = classes ? { class: { type: 'string', value: classes } } : {}
  const nodes: HostNode[] = [{ id: 'n1', kind: 'element', name: 'h1', props }]
  useStyleStore.getState().setHostData({ projectPath: '/p', nodes, selectedId: 'n1', files: [MAIN], astroFiles: [], renderedClasses: [], historyTick: 0 })
  useStyleStore.getState().setHostCallbacks({
    pathOf: () => '0.1',
    commitElementSheet: (commit) => { commits.push(commit) },
    recordUndo: (row) => { rows.push(row) },
    addClass: (name) => { addedClasses.push(name) },
  })
}

const pageEdit: UndoCommand = { label: 'page', undo: () => {}, redo: () => {} }

beforeEach(() => {
  disk = { [MAIN.path]: MAIN_CSS }
  commits = []
  rows = []
  addedClasses = []
  useStyleViewStore.getState()._setView('tokens')
  vi.stubGlobal('bridge', {
    platform: 'darwin',
    onMenu: () => () => {},
    listStyleFiles: async () => ({ files: [MAIN] }),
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
  useStyleStore.getState().setHostCallbacks({ pathOf: null, commitElementSheet: null, recordUndo: null, addClass: null })
})

describe('an element-class edit', () => {
  test('creates the element stylesheet, writes only there, and commits the page import in one step', async () => {
    show('ace-k3f9q28b')
    await act(async () => { root.render(<EmbedEditor />) })
    await setFontSize('20px')
    await until(() => commits.length > 0, () => `no commit: ${JSON.stringify(disk)}`)
    expect(disk[ELEMENTS]).toMatch(/\.ace-k3f9q28b \{\s*font-size: 20px;/)
    expect(disk[MAIN.path]).toBe(MAIN_CSS)
    expect(commits.map((commit) => commit.adds)).toEqual([[]])
    expect(rows).toEqual([])
  })

  test('the first edit on a classless element commits a minted class with the rule as one step', async () => {
    show('')
    await act(async () => { root.render(<EmbedEditor />) })
    await setFontSize('20px')
    await until(() => commits.length > 0, () => `no commit: ${JSON.stringify(disk)}`)
    const [commit] = commits
    const minted = commit?.adds[0]?.className ?? ''
    expect(commit?.adds.map((add) => add.nodeId)).toEqual(['n1'])
    expect(commits).toHaveLength(1)
    expect(minted).toMatch(/^ace-[a-z0-9]{8}$/)
    expect(disk[ELEMENTS]).toContain(`.${minted} {`)
    expect(disk[ELEMENTS]).toMatch(/font-size: 20px;/)
    expect(rows).toEqual([])
    expect(addedClasses).toEqual([])
    const step = commit!.extendUndo(pageEdit)
    await act(async () => { await step.undo() })
    expect(disk[ELEMENTS]).toBe('')
    await act(async () => { await step.redo() })
    expect(disk[ELEMENTS]).toContain(`.${minted} {`)
  })

  test('selecting a classless element or previewing a value adds no class', async () => {
    show('')
    await act(async () => { root.render(<EmbedEditor />) })
    await typeFontSize('20px')
    await act(async () => { await wait(200) })
    expect(commits).toEqual([])
    expect(addedClasses).toEqual([])
    expect(rows).toEqual([])
    expect(disk[ELEMENTS]).toBeUndefined()
  })

  test('a shared-class edit leaves the element stylesheet alone', async () => {
    show('card')
    await act(async () => { root.render(<EmbedEditor />) })
    const card = () => [...host.querySelectorAll<HTMLButtonElement>('.embed-editor_selector-chip')].find((el) => el.textContent === '.card')
    await until(() => card() != null, () => 'no .card chip')
    await act(async () => { card()?.click() })
    await setFontSize('20px')
    await until(() => disk[MAIN.path]?.includes('20px') ?? false, () => `shared class not written: ${JSON.stringify(disk)}`)
    expect(disk[ELEMENTS]).toBeUndefined()
    expect(commits).toEqual([])
  })
})
