// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type EmbedEditorType from '../../electron-renderer/features/style-panel/EmbedEditor.tsx'
import type { useStyleStore as UseStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import type { HostNode } from '../../electron-renderer/features/style-panel/lib/host.ts'
import type { ElementSheetCommit } from '../../engine/page/elementClasses.ts'
import { isElementClass } from '../../shared/elementClass.ts'

const ELEMENT = 'ace-k3f9q28b'
const MAIN = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 }
const ELEMENTS = { rel: 'src/styles/elements.css', name: 'elements.css', path: '/p/src/styles/elements.css', size: 10 }
const MAIN_CSS = '.card {\n  font-size: 16px;\n}\n'
const LAYERED_CSS = '@layer ac.reset, ac.framework, ac.theme, ac.shared;\n\n@layer ac.shared {\n  .card:hover {\n    color: red;\n  }\n}\n'

let EmbedEditor: typeof EmbedEditorType
let useStyleStore: typeof UseStyleStore
let disk: Record<string, string>
let commits: ElementSheetCommit[]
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

const chips = () => [...host.querySelectorAll<HTMLButtonElement>('.embed-editor_selector-chip')]
const labels = () => chips().map((el) => el.textContent)
const active = () => chips().filter((el) => el.classList.contains('is-active')).map((el) => el.textContent)
const first = () => chips()[0]
const preset = (label: string) => [...host.querySelectorAll<HTMLButtonElement>('.embed-editor_selector-preset')].find((el) => el.textContent === label)
const activePresets = () => [...host.querySelectorAll('.embed-editor_selector-preset.is-active')].map((el) => el.textContent)

async function click(el: HTMLElement | null | undefined) {
  await act(async () => { el?.click() })
}

async function openTypography() {
  await until(() => [...host.querySelectorAll('.section-block-title')].some((el) => el.textContent === 'Typography'), () => 'typography section did not mount')
  const title = [...host.querySelectorAll('.section-block-title')].find((el) => el.textContent === 'Typography')
  await act(async () => { title?.closest('button')?.click() })
}

function fontSizeEditor(): HTMLElement | null {
  const input = host.querySelector<HTMLInputElement>('[data-prop="font-size"]')
  return input?.closest('.embed-editor_varconnect')?.querySelector<HTMLElement>('.embed-editor_varconnect-editor') ?? null
}

async function setFontSize(text: string) {
  await openTypography()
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

const colorLabel = () => [...host.querySelectorAll<HTMLButtonElement>('button.u-field-label')].find((el) => el.textContent?.startsWith('Color'))

async function show(classes: string, files = [MAIN]) {
  const node: HostNode = { id: 'n1', kind: 'element', name: 'h1', props: { class: { type: 'string', value: classes } } }
  useStyleStore.getState().setHostData({ projectPath: '/p', nodes: [node], selectedId: node.id, files, astroFiles: [], renderedClasses: [], historyTick: 0, acceptsClass: () => false })
  useStyleStore.getState().setHostCallbacks({
    pathOf: () => '0.1',
    commitElementSheet: (commit) => {
      commits.push(commit)
      const [current] = useStyleStore.getState().nodes
      const [add] = commit.adds
      if (!add || !current) return
      const before = current.props?.['class']
      const value = before?.type === 'string' && before.value ? `${before.value} ${add.className}` : add.className
      useStyleStore.getState().setHostData({ nodes: [{ ...current, props: { ...current.props, class: { type: 'string', value } } }] })
    },
    recordUndo: () => {},
  })
  await act(async () => { root.render(<EmbedEditor />) })
}

beforeEach(async () => {
  disk = { [MAIN.path]: MAIN_CSS }
  commits = []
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
  useStyleStore.getState().setHostData({ projectPath: null, nodes: [], selectedId: null, files: [], astroFiles: [], historyTick: 0, acceptsClass: () => false })
  useStyleStore.getState().setHostCallbacks({ pathOf: null, commitElementSheet: null, recordUndo: null })
})

describe('a state preset follows the active chip', () => {
  test('Hover on the element chip writes the element class :hover', async () => {
    await show(`card ${ELEMENT}`)
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    expect(active()).toEqual([`.${ELEMENT} element`])
    await click(preset(':hover'))
    expect(active()).toEqual([`.${ELEMENT}:hover element`])
    expect(activePresets()).toEqual([':hover'])
    await setFontSize('20px')
    await until(() => /font-size: 20px/.test(disk[ELEMENTS.path] ?? ''), () => `no write: ${JSON.stringify(disk)}`)
    expect(disk[ELEMENTS.path]).toMatch(new RegExp(`\\.${ELEMENT}:hover \\{\\s*font-size: 20px;`))
    expect(disk[MAIN.path]).toBe(MAIN_CSS)
  })

  test('Hover on the pending element chip keeps it active, and the first edit mints the class and writes its :hover', async () => {
    await show('card')
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    await click(preset(':hover'))
    expect(first()?.classList.contains('is-pending')).toBe(true)
    expect(first()?.classList.contains('is-active')).toBe(true)
    expect(active()).toHaveLength(1)
    expect(activePresets()).toEqual([':hover'])
    await setFontSize('20px')
    await until(() => commits.length > 0, () => `no commit: ${JSON.stringify(disk)}`)
    const minted = commits[0]?.adds[0]?.className ?? ''
    expect(commits).toHaveLength(1)
    expect(isElementClass(minted)).toBe(true)
    expect(disk[ELEMENTS.path]).toMatch(new RegExp(`\\.${minted}:hover \\{\\s*font-size: 20px;`))
    expect(disk[ELEMENTS.path]).not.toMatch(new RegExp(`\\.${minted} \\{`))
    expect(disk[MAIN.path]).toBe(MAIN_CSS)
  })

  test('Hover on the pending element chip shows the :hover values', async () => {
    disk[MAIN.path] = `${MAIN_CSS}\n.card:hover {\n  color: red;\n}\n`
    await show('card')
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    await openTypography()
    const color = () => host.querySelector<HTMLInputElement>('[data-prop="color"]')
    await until(() => color() != null, () => 'color field did not show')
    expect(color()?.value).not.toBe('red')
    await click(preset(':hover'))
    await until(() => color()?.value === 'red', () => `color: ${color()?.value}`)
  })

  test('::before on the pending element chip mints into the element class ::before', async () => {
    await show('card')
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    await click(preset('::before'))
    expect(activePresets()).toEqual(['::before'])
    await setFontSize('20px')
    await until(() => commits.length > 0, () => `no commit: ${JSON.stringify(disk)}`)
    const minted = commits[0]?.adds[0]?.className ?? ''
    expect(disk[ELEMENTS.path]).toMatch(new RegExp(`\\.${minted}::before \\{[^}]*font-size: 20px;`))
  })

  test('clicking the active preset on the pending chip returns to the plain pending chip', async () => {
    await show('card')
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    await click(preset(':hover'))
    await click(preset(':hover'))
    expect(activePresets()).toEqual([])
    expect(first()?.classList.contains('is-active')).toBe(true)
    await setFontSize('20px')
    await until(() => commits.length > 0, () => `no commit: ${JSON.stringify(disk)}`)
    const minted = commits[0]?.adds[0]?.className ?? ''
    expect(disk[ELEMENTS.path]).toMatch(new RegExp(`\\.${minted} \\{\\s*font-size: 20px;`))
  })
})

describe('a shared state hidden by the element class', () => {
  test('is marked Overridden by this element and jumps to the element class :hover', async () => {
    disk[ELEMENTS.path] = `.${ELEMENT}:hover {\n  color: blue;\n}\n`
    disk[MAIN.path] = LAYERED_CSS
    await show(`card ${ELEMENT}`, [ELEMENTS, MAIN])
    await until(() => labels().includes('.card:hover'), () => `chips: ${JSON.stringify(labels())}`)
    await click(chips().find((el) => el.textContent === '.card:hover'))
    expect(active()).toEqual(['.card:hover'])
    await openTypography()
    await until(() => colorLabel() != null, () => 'color label did not show')
    expect(colorLabel()?.closest('.is-overridden')).not.toBeNull()
    await click(colorLabel())
    const note = host.querySelector('.embed-editor_override-note')
    expect(note?.textContent).toContain('Overridden by this element')
    await click(note?.querySelector<HTMLButtonElement>('.embed-editor_override-note-sel'))
    expect(active()).toEqual([`.${ELEMENT}:hover element`])
    expect(activePresets()).toEqual([':hover'])
  })
})
