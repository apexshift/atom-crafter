// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import EmbedEditor from '../../electron-renderer/features/style-panel/EmbedEditor.tsx'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import { useStyleViewStore } from '../../electron-renderer/features/style-panel/useStyleViewStore.ts'
import type { HostNode } from '../../electron-renderer/features/style-panel/lib/host.ts'

const MAIN = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 }
const ELEMENTS = '/p/src/styles/elements.css'
const MAIN_CSS = '.card {\n  font-size: 16px;\n}\n'

let disk: Record<string, string>
let imported: string[]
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

function show(classes: string) {
  const nodes: HostNode[] = [{ id: 'n1', kind: 'element', name: 'h1', props: { class: { type: 'string', value: classes } } }]
  useStyleStore.getState().setHostData({ projectPath: '/p', nodes, selectedId: 'n1', files: [MAIN], astroFiles: [], renderedClasses: [], historyTick: 0 })
  useStyleStore.getState().setHostCallbacks({ pathOf: () => '0.1', importStylesheet: (rel) => { imported.push(rel) } })
}

beforeEach(() => {
  disk = { [MAIN.path]: MAIN_CSS }
  imported = []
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
  useStyleStore.getState().setHostCallbacks({ pathOf: null, importStylesheet: null })
})

describe('an element-class edit', () => {
  test('creates the element stylesheet, writes only there, and has the open file import it', async () => {
    show('ace-k3f9q28b')
    await act(async () => { root.render(<EmbedEditor />) })
    await setFontSize('20px')
    await until(() => disk[ELEMENTS] !== undefined, () => `no element stylesheet: ${JSON.stringify(disk)}`)
    expect(disk[ELEMENTS]).toMatch(/\.ace-k3f9q28b \{\s*font-size: 20px;/)
    expect(disk[MAIN.path]).toBe(MAIN_CSS)
    expect(imported).toEqual(['src/styles/elements.css'])
  })

  test('a shared-class edit leaves the element stylesheet alone', async () => {
    show('card')
    await act(async () => { root.render(<EmbedEditor />) })
    await setFontSize('20px')
    await until(() => disk[MAIN.path]?.includes('20px') ?? false, () => `shared class not written: ${JSON.stringify(disk)}`)
    expect(disk[ELEMENTS]).toBeUndefined()
    expect(imported).toEqual([])
  })
})
