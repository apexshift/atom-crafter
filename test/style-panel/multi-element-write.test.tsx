// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type EmbedEditorType from '../../electron-renderer/features/style-panel/EmbedEditor.tsx'
import type { useStyleStore as UseStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import type { HostNode, UndoCommand } from '../../electron-renderer/features/style-panel/lib/host.ts'
import type { ElementSheetCommit } from '../../engine/page/elementClasses.ts'
import { isElementClass, mintElementClass } from '../../shared/elementClass.ts'

const MAIN = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 }
const ELEMENTS = { rel: 'src/styles/elements.css', name: 'elements.css', path: '/p/src/styles/elements.css', size: 10 }
const MAIN_CSS = '.card {\n  font-size: 16px;\n}\n\n.hero {\n  color: red;\n}\n\np {\n  margin: 0;\n}\n'
const A = mintElementClass(new Set())
const B = mintElementClass(new Set([A]))
const C = mintElementClass(new Set([A, B]))

let EmbedEditor: typeof EmbedEditorType
let useStyleStore: typeof UseStyleStore
let disk: Record<string, string>
let commits: ElementSheetCommit[]
let rows: UndoCommand[]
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

const labels = () => [...host.querySelectorAll<HTMLButtonElement>('.embed-editor_selector-chip')].map((el) => el.textContent)

function fontSizeEditor(): HTMLElement | null {
  const input = host.querySelector<HTMLInputElement>('[data-prop="font-size"]')
  return input?.closest('.embed-editor_varconnect')?.querySelector<HTMLElement>('.embed-editor_varconnect-editor') ?? null
}

async function setFontSize(text: string) {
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
  await act(async () => { editor.blur() })
}

function paragraph(id: string, classes: string): HostNode {
  return { id, kind: 'element', name: 'p', props: classes ? { class: { type: 'string', value: classes } } : {} }
}

async function show(nodes: HostNode[], files = [MAIN]) {
  const selectedIds = nodes.map((node) => node.id)
  useStyleStore.getState().setHostData({ projectPath: '/p', nodes, selectedId: selectedIds.at(-1) ?? null, selectedIds, files, astroFiles: [], renderedClasses: [], historyTick: 0 })
  useStyleStore.getState().setHostCallbacks({
    pathOf: () => '0.1',
    commitElementSheet: (commit) => { commits.push(commit) },
    recordUndo: (row) => { rows.push(row) },
  })
  await act(async () => { root.render(<EmbedEditor />) })
}

const pageEdit: UndoCommand = { label: 'page', undo: () => {}, redo: () => {} }

beforeEach(async () => {
  disk = { [MAIN.path]: MAIN_CSS }
  commits = []
  rows = []
  vi.resetModules()
  EmbedEditor = (await import('../../electron-renderer/features/style-panel/EmbedEditor.tsx')).default
  useStyleStore = (await import('../../electron-renderer/features/style-panel/useStyleStore.ts')).useStyleStore
  ;(await import('../../electron-renderer/features/style-panel/useStyleViewStore.ts')).useStyleViewStore.getState()._setView('tokens')
  vi.stubGlobal('bridge', {
    platform: 'darwin',
    onMenu: () => () => {},
    listStyleFiles: async () => ({ files: useStyleStore.getState().files }),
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
  useStyleStore.getState().setHostData({ projectPath: null, nodes: [], selectedId: null, selectedIds: [], files: [], astroFiles: [], historyTick: 0 })
  useStyleStore.getState().setHostCallbacks({ pathOf: null, commitElementSheet: null, recordUndo: null })
})

describe('an edit on several elements', () => {
  test('writes each element class rule in one undo step, even when the anchor already has a rule', async () => {
    const before = `.${C} {\n  color: blue;\n}\n`
    disk[ELEMENTS.path] = before
    await show([paragraph('n1', A), paragraph('n2', B), paragraph('n3', C)], [ELEMENTS, MAIN])
    await until(() => labels().includes(`.${C} element`), () => `chips: ${JSON.stringify(labels())}`)
    await setFontSize('20px')
    await until(() => commits.length > 0, () => `no commit: ${JSON.stringify(disk)}`)
    const sheet = disk[ELEMENTS.path] ?? ''
    for (const name of [A, B, C]) expect(sheet).toMatch(new RegExp(`\\.${name} \\{[^}]*font-size: 20px;`))
    expect(sheet).toMatch(new RegExp(`\\.${C} \\{[^}]*color: blue;`))
    expect(disk[MAIN.path]).toBe(MAIN_CSS)
    expect(commits).toHaveLength(1)
    expect(commits[0]?.adds).toEqual([])
    expect(rows).toEqual([])
    const step = commits[0]!.extendUndo(pageEdit)
    await act(async () => { await step.undo() })
    expect(disk[ELEMENTS.path]).toBe(before)
  })

  test('committing the same value again records no second step', async () => {
    disk[ELEMENTS.path] = `.${C} {\n  color: blue;\n}\n`
    await show([paragraph('n1', A), paragraph('n2', B), paragraph('n3', C)], [ELEMENTS, MAIN])
    await until(() => labels().includes(`.${C} element`), () => `chips: ${JSON.stringify(labels())}`)
    await setFontSize('20px')
    await until(() => commits.length > 0, () => `no commit: ${JSON.stringify(disk)}`)
    const sheet = disk[ELEMENTS.path]
    await until(() => fontSizeEditor() != null, () => 'font-size field closed')
    const editor = fontSizeEditor()
    editor?.focus()
    if (editor) editor.textContent = '20px'
    await act(async () => {
      editor?.dispatchEvent(new Event('input', { bubbles: true }))
      await wait(180)
    })
    await act(async () => { editor?.blur() })
    await act(async () => { await wait(300) })
    expect(disk[ELEMENTS.path]).toBe(sheet)
    expect(commits).toHaveLength(1)
    expect(rows).toEqual([])
  })

  test('mints a class for each classless element in the same step', async () => {
    await show([paragraph('n1', A), paragraph('n2', 'card'), paragraph('n3', '')])
    await until(() => labels().includes('element'), () => `chips: ${JSON.stringify(labels())}`)
    await setFontSize('20px')
    await until(() => commits.length > 0, () => `no commit: ${JSON.stringify(disk)}`)
    expect(commits).toHaveLength(1)
    const adds = commits[0]?.adds ?? []
    expect(adds.map((add) => add.nodeId).sort()).toEqual(['n2', 'n3'])
    const minted = adds.map((add) => add.className)
    expect(new Set(minted).size).toBe(2)
    expect(minted.every(isElementClass)).toBe(true)
    expect(minted).not.toContain(A)
    const sheet = disk[ELEMENTS.path] ?? ''
    for (const name of [A, ...minted]) expect(sheet).toMatch(new RegExp(`\\.${name} \\{[^}]*font-size: 20px;`))
    expect(disk[MAIN.path]).toBe(MAIN_CSS)
    expect(rows).toEqual([])
    const step = commits[0]!.extendUndo(pageEdit)
    await act(async () => { await step.undo() })
    expect(disk[ELEMENTS.path]).toBe('')
  })

  test('a clear takes the property off each element class in one undo step', async () => {
    const before = [A, B, C].map((name) => `.${name} {\n  font-size: 20px;\n  color: blue;\n}\n`).join('\n')
    disk[ELEMENTS.path] = before
    await show([paragraph('n1', A), paragraph('n2', B), paragraph('n3', C)], [ELEMENTS, MAIN])
    await until(() => labels().includes(`.${C} element`), () => `chips: ${JSON.stringify(labels())}`)
    await setFontSize('')
    await until(() => commits.length > 0, () => `no commit: ${JSON.stringify(disk)}`)
    const sheet = disk[ELEMENTS.path] ?? ''
    expect(sheet).not.toContain('font-size')
    for (const name of [A, B, C]) expect(sheet).toMatch(new RegExp(`\\.${name} \\{[^}]*color: blue;`))
    expect(commits[0]?.adds).toEqual([])
    expect(rows).toEqual([])
    const step = commits[0]!.extendUndo(pageEdit)
    await act(async () => { await step.undo() })
    expect(disk[ELEMENTS.path]).toBe(before)
  })
})

describe('the shared chips of several elements', () => {
  test('are the classes every selected element has', async () => {
    await show([paragraph('n1', `card ${A}`), paragraph('n2', `card hero ${B}`), paragraph('n3', `card hero ${C}`)])
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    await act(async () => { await wait(200) })
    expect(labels()).toEqual([`.${C} element`, '.card'])
  })

  test('one element keeps every chip that styles it', async () => {
    await show([paragraph('n3', `card hero ${C}`)])
    await until(() => labels().includes('.hero'), () => `chips: ${JSON.stringify(labels())}`)
    expect(labels()).toEqual([`.${C} element`, '.card', '.hero', 'p'])
  })
})
