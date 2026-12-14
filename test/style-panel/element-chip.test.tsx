// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import EmbedEditor from '../../electron-renderer/features/style-panel/EmbedEditor.tsx'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import { useStyleViewStore } from '../../electron-renderer/features/style-panel/useStyleViewStore.ts'
import type { HostNode } from '../../electron-renderer/features/style-panel/lib/host.ts'
import type { ElementSheetCommit } from '../../engine/page/elementClasses.ts'
import { isElementClass } from '../../shared/elementClass.ts'

const MAIN = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 }
const MAIN_CSS = '.card {\n  font-size: 16px;\n}\n\nh1 {\n  margin: 0;\n}\n'

let disk: Record<string, string>
let commits: ElementSheetCommit[]
let opened: Array<[string, string]>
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
const chip = (label: string) => {
  const found = chips().find((el) => el.textContent === label)
  if (!found) throw new Error(`no ${label} chip in ${JSON.stringify(labels())}`)
  return found
}
const first = () => chips()[0]

function classed(classes: string): NonNullable<HostNode['props']> {
  return classes ? { class: { type: 'string', value: classes } } : {}
}

async function show(node: HostNode, acceptsClass: (name: string) => boolean = () => false) {
  useStyleStore.getState().setHostData({ projectPath: '/p', nodes: [node], selectedId: node.id, files: [MAIN], astroFiles: [], renderedClasses: [], historyTick: 0, acceptsClass })
  useStyleStore.getState().setHostCallbacks({
    pathOf: () => '0.1',
    commitElementSheet: (commit) => {
      commits.push(commit)
      const { nodes } = useStyleStore.getState()
      const [current] = nodes
      const [add] = commit.adds
      if (!add || !current) return
      const before = current.props?.['class']
      const value = before?.type === 'string' && before.value ? `${before.value} ${add.className}` : add.className
      useStyleStore.getState().setHostData({ nodes: [{ ...current, props: { ...current.props, class: { type: 'string', value } } }] })
    },
    recordUndo: () => {},
    openComponent: (name, nodeId) => { opened.push([name, nodeId]) },
  })
  await act(async () => { root.render(<EmbedEditor />) })
}

const element = (classes: string): HostNode => ({ id: 'n1', kind: 'element', name: 'h1', props: classed(classes) })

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

async function click(el: HTMLElement | undefined) {
  await act(async () => { el?.click() })
}

beforeEach(() => {
  disk = { [MAIN.path]: MAIN_CSS }
  commits = []
  opened = []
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
  useStyleStore.getState().setHostData({ projectPath: null, nodes: [], selectedId: null, files: [], astroFiles: [], historyTick: 0, acceptsClass: () => false })
  useStyleStore.getState().setHostCallbacks({ pathOf: null, commitElementSheet: null, recordUndo: null, openComponent: null })
})

describe('the element chip', () => {
  test('comes first, before the shared classes and the tag, and starts active', async () => {
    await show(element('card ace-k3f9q28b'))
    await until(() => labels().includes('h1') && labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    expect(labels()).toEqual(['.ace-k3f9q28b element', '.card', 'h1'])
    expect(active()).toEqual(['.ace-k3f9q28b element'])
    expect(first()?.classList.contains('is-pending')).toBe(false)
  })

  test('a classless element starts on a dashed pending element chip', async () => {
    await show(element(''))
    await until(() => labels().includes('h1'), () => `chips: ${JSON.stringify(labels())}`)
    expect(first()?.classList.contains('is-pending')).toBe(true)
    expect(first()?.classList.contains('is-active')).toBe(true)
    expect(active()).toHaveLength(1)
  })

  test('an element with only a shared class starts on the pending element chip, and the first edit makes it real', async () => {
    await show(element('card'))
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    expect(first()?.classList.contains('is-pending')).toBe(true)
    expect(first()?.classList.contains('is-active')).toBe(true)
    expect(chip('.card').classList.contains('is-active')).toBe(false)
    await setFontSize('20px')
    await until(() => commits.length > 0, () => `no commit: ${JSON.stringify(disk)}`)
    const minted = commits[0]?.adds[0]?.className ?? ''
    expect(isElementClass(minted)).toBe(true)
    expect(disk[MAIN.path]).toBe(MAIN_CSS)
    await until(() => first()?.textContent === `.${minted} element`, () => `chips: ${JSON.stringify(labels())}`)
    expect(first()?.classList.contains('is-pending')).toBe(false)
    expect(active()).toEqual([`.${minted} element`])
  })

  test('clicking a shared chip targets it, and clicking it again returns to the element chip', async () => {
    await show(element('card ace-k3f9q28b'))
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    await click(chip('.card'))
    expect(active()).toEqual(['.card'])
    await click(chip('.card'))
    expect(active()).toEqual(['.ace-k3f9q28b element'])
  })

  test('clicking a shared chip again returns to the pending element chip', async () => {
    await show(element('card'))
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    await click(chip('.card'))
    expect(active()).toEqual(['.card'])
    expect(first()?.classList.contains('is-active')).toBe(false)
    await click(chip('.card'))
    expect(first()?.classList.contains('is-pending')).toBe(true)
    expect(first()?.classList.contains('is-active')).toBe(true)
    expect(chip('.card').classList.contains('is-active')).toBe(false)
  })

  test('clicking the active element chip opens the read-only winning values', async () => {
    await show(element('card ace-k3f9q28b'))
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    await click(first())
    expect(active()).toEqual([])
    await click(first())
    expect(active()).toEqual(['.ace-k3f9q28b element'])
  })

  test('clicking the active pending chip opens the read-only winning values', async () => {
    await show(element('card'))
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    await click(first())
    expect(active()).toEqual([])
    expect(first()?.classList.contains('is-pending')).toBe(true)
    await click(first())
    expect(first()?.classList.contains('is-active')).toBe(true)
  })

  test('Style this element only is gone', async () => {
    await show(element('card'))
    await until(() => labels().includes('.card'), () => `chips: ${JSON.stringify(labels())}`)
    expect(host.textContent).not.toContain('Style this element only')
  })
})

describe('a component that does not accept class', () => {
  const instance: HostNode = { id: 'n1', kind: 'component', name: 'Badge', props: {} }

  test('says so and opens the component', async () => {
    await show(instance)
    const button = () => [...host.querySelectorAll('button')].find((el) => el.textContent === 'Open component')
    await until(() => button() != null, () => `no Open component button: ${host.textContent}`)
    expect(host.textContent).toMatch(/Badge does not accept class/)
    expect(host.querySelector('.embed-editor_selector-chip.is-pending')).toBeNull()
    await click(button())
    expect(opened).toEqual([['Badge', 'n1']])
  })

  test('a component that accepts class gets the pending element chip and no notice', async () => {
    await show({ id: 'n1', kind: 'component', name: 'Card', props: {} }, (name) => name === 'Card')
    await until(() => first() != null, () => 'no chips')
    expect(first()?.classList.contains('is-pending')).toBe(true)
    expect(host.textContent).not.toContain('Open component')
  })
})
