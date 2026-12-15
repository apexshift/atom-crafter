// @vitest-environment jsdom
// A burst of typing in a Style panel token value field is one Undo history row.
// The undo shortcut uses that row. It does not walk the field's own text history.

import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { EditorView } from '@codemirror/view'
import EmbedEditor from '../../electron-renderer/features/style-panel/EmbedEditor.tsx'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import { useStyleViewStore } from '../../electron-renderer/features/style-panel/useStyleViewStore.ts'
import { useUndoStack } from '../../electron-renderer/features/pages/useUndoStack.ts'
import { useUndoShortcuts, type UndoShortcutsDeps } from '../../electron-renderer/features/pages/useUndoShortcuts.ts'
import { UndoRedoGroup, undoHistoryRows } from '../../electron-renderer/app/UndoRedoGroup.tsx'
import { COALESCE_MS, type UndoCommand } from '../../engine/page/history.ts'
import type { HostNode } from '../../electron-renderer/features/style-panel/lib/host.ts'

const nativeUndo = vi.fn()
const nativeRedo = vi.fn()
const menus = new Map<string, () => void>()

const SHEET = { rel: 'src/styles/main.css', name: 'main.css', path: '/p/src/styles/main.css', size: 10 }
const NODES: HostNode[] = [
  { id: 'n1', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'card' } } },
]
const ORIGINAL = '.card {\n  font-size: 16px;\n}\n'

let css = ORIGINAL
const writes: string[] = []
let host: HTMLDivElement
let root: Root

const latest: {
  steps: { past: readonly string[]; future: readonly string[] }
  push: (cmd: UndoCommand) => void
  record: (cmd: UndoCommand) => void
  undo: () => Promise<void>
  redo: () => Promise<void>
} = {
  steps: { past: [], future: [] },
  push: () => {},
  record: () => {},
  undo: async () => {},
  redo: async () => {},
}

const ref = <T,>(current: T) => ({ current })

function shortcutDeps(undo: () => void, redo: () => void): UndoShortcutsDeps {
  return {
    undo,
    redo,
    removeNodes: vi.fn(),
    duplicateNode: vi.fn(),
    copyNode: vi.fn(),
    pasteNode: vi.fn(),
    flushSave: vi.fn(async () => {}),
    showToast: vi.fn(),
    pageStateRef: ref({ pageState: null, currentPage: null }),
    selectedIdRef: ref(null),
    appModeRef: ref({ preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false }),
    nodeClipboardRef: ref(null),
    cmsOpenRef: ref(false),
    selectionKeysRef: ref([]),
    projectRef: ref(null),
    setInsertOpen: vi.fn(),
    requestConvertRef: ref(() => {}),
    canUnlinkNodeRef: ref(() => false),
    unlinkNodeRef: ref(async () => {}),
    openCodeDockRef: ref(null),
  }
}

function Harness() {
  const stack = useUndoStack({
    onStep: () => {
      useStyleStore.getState().setHostData({ historyTick: useStyleStore.getState().historyTick + 1 })
    },
    showToast: () => {},
  })
  latest.steps = stack.steps
  latest.push = stack.push
  latest.record = stack.record
  latest.undo = stack.undo
  latest.redo = stack.redo
  useStyleStore.getState().setHostCallbacks({
    recordUndo: (cmd) => latest.record(cmd),
    pathOf: () => '0.1',
  })
  useUndoShortcuts(shortcutDeps(() => { void stack.undo() }, () => { void stack.redo() }))
  return (
    <>
      <UndoRedoGroup steps={stack.steps} onUndo={() => { void stack.undo() }} onRedo={() => { void stack.redo() }} onGoTo={() => {}} />
      <EmbedEditor />
    </>
  )
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function until(pred: () => boolean, label: string | (() => string)) {
  const start = Date.now()
  while (!pred()) {
    if (Date.now() - start > 4000) throw new Error(typeof label === 'function' ? label() : label)
    await act(async () => { await wait(40) })
  }
}

function historyLabels() {
  return undoHistoryRows(latest.steps).map((row) => row.label)
}

function styleRows() {
  return latest.steps.past.filter((label) => label.startsWith('Edit styles'))
}

function fontSizeField() {
  const input = host.querySelector<HTMLInputElement>('[data-prop="font-size"]')
  const editor = input?.closest('.embed-editor_varconnect')?.querySelector<HTMLElement>('.embed-editor_varconnect-editor') ?? null
  return { input, editor }
}

function fieldText(editor: HTMLElement) {
  return (editor.textContent ?? '').replace(/\u200B/g, '')
}

async function openTypography() {
  await until(() => [...host.querySelectorAll('.section-block-title')].some((el) => el.textContent === 'Typography'), 'typography section did not mount')
  const title = [...host.querySelectorAll('.section-block-title')].find((el) => el.textContent === 'Typography')
  await act(async () => { title?.closest('button')?.click() })
  await until(() => fontSizeField().editor != null, 'font-size field did not open')
}

async function typeInField(text: string) {
  const { editor } = fontSizeField()
  if (!editor) throw new Error(`font-size field missing for ${text}`)
  editor.focus()
  editor.textContent = text
  await act(async () => {
    editor.dispatchEvent(new Event('input', { bubbles: true }))
    await wait(180)
  })
}

beforeEach(() => {
  css = ORIGINAL
  writes.length = 0
  menus.clear()
  nativeUndo.mockClear()
  nativeRedo.mockClear()
  useStyleViewStore.getState()._setView('tokens')
  useStyleStore.getState().setHostData({
    projectPath: '/p',
    nodes: NODES,
    selectedId: 'n1',
    files: [SHEET],
    astroFiles: [],
    renderedClasses: [],
    historyTick: 0,
  })
  vi.stubGlobal('bridge', {
    platform: 'darwin',
    onMenu: (channel: string, cb: () => void) => {
      menus.set(channel, cb)
      return () => { menus.delete(channel) }
    },
    nativeUndo,
    nativeRedo,
    listStyleFiles: async () => ({ files: [SHEET] }),
    listAstroStyleFiles: async () => ({ files: [] }),
    listAssets: async () => ({ entries: [] }),
    readStyleFile: async () => ({ css }),
    writeStyleFile: async (payload: { css: string }) => {
      writes.push(payload.css)
      css = payload.css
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

describe('undo while typing in a token value field', () => {
  test('a burst is one Undo history row, and the shortcut undoes and redoes it', async () => {
    await act(async () => { root.render(<Harness />) })
    let inserted = true
    await act(async () => {
      latest.push({
        label: 'Insert div',
        undo: () => { inserted = false },
        redo: () => { inserted = true },
      })
    })

    const plain = document.createElement('input')
    document.body.appendChild(plain)
    plain.focus()
    nativeUndo.mockClear()
    await act(async () => { menus.get('undo')?.() })
    expect(nativeUndo).toHaveBeenCalledTimes(1)
    expect(inserted).toBe(true)
    expect(latest.steps.past).toEqual(['Insert div'])
    plain.remove()

    ;(document.activeElement as HTMLElement | null)?.blur()
    nativeUndo.mockClear()
    await act(async () => { menus.get('undo')?.() })
    expect(nativeUndo).not.toHaveBeenCalled()
    expect(inserted).toBe(false)
    await act(async () => { menus.get('redo')?.() })
    expect(inserted).toBe(true)

    await openTypography()
    const card = [...host.querySelectorAll('button')].find((el) => el.textContent?.trim() === '.card')
    if (!card) throw new Error('shared chip missing')
    await act(async () => { card.click() })
    const { editor } = fontSizeField()
    if (!editor) throw new Error('font-size field missing')
    expect(fieldText(editor)).toContain('16px')

    editor.focus()
    expect(document.activeElement).toBe(editor)
    await typeInField('18px')
    await typeInField('20px')
    await until(
      () => css.includes('20px'),
      () => `stylesheet did not take the burst: ${writes.map((w) => w.match(/font-size:[^;]+/)?.[0]).join(' || ')}`,
    )

    expect(document.activeElement).toBe(editor)
    expect(styleRows()).toEqual([styleRows()[0]])
    expect(latest.steps.past).toHaveLength(2)
    expect(latest.steps.past[0]).toBe('Insert div')
    expect(latest.steps.past[1]).toMatch(/^Edit styles /)
    expect(historyLabels().filter((label) => label.startsWith('Edit styles'))).toHaveLength(1)

    nativeUndo.mockClear()
    nativeRedo.mockClear()
    await act(async () => { menus.get('undo')?.() })
    await until(() => css.includes('16px') && !css.includes('20px'), `undo did not restore the stylesheet: ${css}`)
    expect(nativeUndo).not.toHaveBeenCalled()
    expect(styleRows()).toEqual([])
    expect(latest.steps.past).toEqual(['Insert div'])
    expect(latest.steps.future[0]).toMatch(/^Edit styles /)
    await until(() => fieldText(editor).includes('16px'), `field still shows ${fieldText(editor)}`)

    await act(async () => { menus.get('redo')?.() })
    await until(() => css.includes('20px'), `redo did not restore the burst: ${css}`)
    expect(nativeRedo).not.toHaveBeenCalled()
    expect(styleRows()).toHaveLength(1)
    await until(() => fieldText(editor).includes('20px'), `field did not restore ${fieldText(editor)}`)

    nativeRedo.mockClear()
    await act(async () => { menus.get('undo')?.() })
    await until(() => css.includes('16px'), 'second undo did not restore')
    editor.focus()
    await act(async () => {
      editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', metaKey: true, bubbles: true }))
      await wait(80)
    })
    await until(() => css.includes('20px'), `keyboard redo did not restore the burst: ${css}`)
    expect(nativeRedo).not.toHaveBeenCalled()
    expect(styleRows()).toHaveLength(1)

    await act(async () => { await wait(COALESCE_MS + 200) })
    const rowsBeforeLeave = latest.steps.past.slice()
    await act(async () => {
      editor.blur()
      await wait(250)
    })
    expect(latest.steps.past).toEqual(rowsBeforeLeave)
    expect(styleRows()).toHaveLength(1)

    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="Undo history"]')?.click() })
    const shown = [...document.querySelectorAll('[role="menuitem"]')].map((row) => row.textContent)
    expect(shown.filter((label) => label?.startsWith('Edit styles'))).toEqual([rowsBeforeLeave[1]])
    expect(shown).toContain('Insert div')
  })
})

function rawCssContent() {
  const content = host.querySelector('[aria-label^="CSS for"] .cm-content')
  return content instanceof HTMLElement ? content : null
}

function rawCssText() {
  const content = rawCssContent()
  return content ? EditorView.findFromDOM(content).state.doc.toString() : null
}

function fontSizeOf(text: string | null) {
  return text?.match(/font-size:\s*(\S+?);/)?.[1] ?? null
}

async function switchStyleView(next: 'tokens' | 'css') {
  await act(async () => { useStyleViewStore.getState().requestView?.(next); await wait(40) })
}

async function replaceRawCss(text: string) {
  const content = rawCssContent()
  if (!content) throw new Error('raw CSS editor missing')
  const view = EditorView.findFromDOM(content)
  content.focus()
  await act(async () => {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
    await wait(40)
  })
}

describe('undo while typing in the raw CSS view', () => {
  test('a burst is one Undo history row before save, and switching views keeps it', async () => {
    await act(async () => { root.render(<Harness />) })
    let inserted = true
    await act(async () => {
      latest.push({
        label: 'Insert div',
        undo: () => { inserted = false },
        redo: () => { inserted = true },
      })
    })
    await openTypography()
    const card = [...host.querySelectorAll('button')].find((el) => el.textContent?.trim() === '.card')
    if (!card) throw new Error('shared chip missing')
    await act(async () => { card.click() })
    await until(() => {
      useStyleViewStore.getState().requestView?.('css')
      return fontSizeOf(rawCssText()) != null
    }, 'raw CSS editor did not show the rule')
    const seeded = rawCssText() ?? ''
    const seededSize = fontSizeOf(seeded)
    if (!seededSize) throw new Error('raw CSS editor missing')
    const burstSize = seededSize === '22px' ? '24px' : '22px'
    const mid = seeded.replace(seededSize, seededSize === '18px' ? '19px' : '18px')
    const burst = seeded.replace(seededSize, burstSize)
    const fileBefore = css
    await replaceRawCss(mid)
    await replaceRawCss(burst)
    await until(() => rawCssText() === burst, `draft did not take the burst: ${rawCssText()}`)
    expect(css).toBe(fileBefore)
    expect(latest.steps.past[0]).toBe('Insert div')
    expect(styleRows()).toHaveLength(1)
    const content = rawCssContent()
    if (!content) throw new Error('raw CSS editor missing')
    content.focus()
    nativeUndo.mockClear()
    await act(async () => { menus.get('undo')?.() })
    await until(() => rawCssText() === seeded, `undo did not restore the rule text: ${rawCssText()}`)
    expect(nativeUndo).not.toHaveBeenCalled()
    expect(css).toBe(fileBefore)
    expect(latest.steps.past).toEqual(['Insert div'])
    expect(latest.steps.future[0]).toMatch(/^Edit styles /)
    nativeRedo.mockClear()
    content.focus()
    await act(async () => {
      content.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', metaKey: true, bubbles: true }))
      await wait(40)
    })
    await until(() => rawCssText() === burst, `redo did not restore the burst: ${rawCssText()}`)
    expect(nativeRedo).not.toHaveBeenCalled()
    expect(css).toBe(fileBefore)
    expect(styleRows()).toHaveLength(1)
    const rowsAfterBurst = latest.steps.past.slice()
    await switchStyleView('tokens')
    await until(
      () => useStyleViewStore.getState().view === 'tokens' && css.includes(burstSize),
      () => `leaving the raw CSS view did not save the burst: ${css}`,
    )
    expect(latest.steps.past).toEqual(rowsAfterBurst)
    expect(inserted).toBe(true)
    await switchStyleView('css')
    await until(() => rawCssText()?.includes(burstSize) === true, 'raw CSS view did not keep the burst')
    expect(latest.steps.past).toEqual(rowsAfterBurst)
    nativeUndo.mockClear()
    rawCssContent()?.focus()
    await act(async () => { menus.get('undo')?.() })
    await until(
      () => css.includes(seededSize) && !css.includes(burstSize),
      () => `undo did not restore the saved rule: ${css}`,
    )
    expect(nativeUndo).not.toHaveBeenCalled()
    expect(latest.steps.past).toEqual(['Insert div'])
    await until(() => rawCssText()?.includes(seededSize) === true, `editor still shows ${rawCssText()}`)
    nativeRedo.mockClear()
    await act(async () => { menus.get('redo')?.() })
    await until(() => css.includes(burstSize), () => `redo did not restore the saved burst: ${css}`)
    expect(nativeRedo).not.toHaveBeenCalled()
    expect(styleRows()).toHaveLength(1)
    expect(inserted).toBe(true)
  })
})
