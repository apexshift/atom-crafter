// @vitest-environment jsdom
// Style card Tokens | CSS view. The radiogroup swaps the declaration stack for
// the selected rule's CSS, and leaving CSS writes the draft back only when it
// changed and the save accepts it.

import React from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest'
import { EditorView } from '@codemirror/view'
import postcss from 'postcss'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { StyleCard } from '../../electron-renderer/features/style-panel/StyleCard.tsx'
import { useStyleViewStore } from '../../electron-renderer/features/style-panel/useStyleViewStore.ts'
import { STATES } from '../../electron-renderer/features/style-panel/lib/resolved'
import type { ResolvedStyle } from '../../electron-renderer/features/style-panel/lib/resolved'
import type { ParsedRule } from '../../electron-renderer/features/style-panel/lib/types'

const settle = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms))

function ruleWithRed(): ParsedRule {
  const root = postcss.parse('.card {\n  color: red;\n}')
  const node = root.first
  if (!node || node.type !== 'rule') throw new Error('fixture rule missing')
  return {
    ruleId: 'r1',
    order: 0,
    embedKey: 'e',
    embedLabel: 'e',
    fromComponent: false,
    componentName: null,
    regionIndex: 0,
    node,
    selectorText: '.card',
    atContext: [],
    selectors: [],
    declarations: [],
  }
}

function resolved(rule: ParsedRule | null): ResolvedStyle {
  return { props: new Map(), selectedRule: rule, contexts: [''], states: STATES }
}

describe('Style view toggle', () => {
  let host: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  const rule = ruleWithRed()

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    useStyleViewStore.getState()._setView('tokens')
    useStyleViewStore.getState()._setRequestView(null)
  })
  afterEach(async () => {
    await act(async () => { root.unmount() })
    host.remove()
  })

  const render = (node: React.ReactNode) =>
    act(async () => { root.render(node); await settle(20) })

  const ruleEditor = () => host.querySelector<HTMLElement>('[aria-label="CSS for .card"]')

  const editorText = () =>
    [...(ruleEditor()?.querySelectorAll<HTMLElement>('.cm-line') ?? [])]
      .map((line) => line.textContent ?? '')
      .join('\n')
      .trim()

  // The toggle lives in the panel header outside StyleCard. Drive it via the
  // store's requestView handler that StyleCard registers on mount.
  const switchView = (next: 'tokens' | 'css') => act(async () => {
    useStyleViewStore.getState().requestView?.(next)
    await settle(20)
  })

  const currentView = () => useStyleViewStore.getState().view

  const replaceEditor = (text: string) => act(async () => {
    const content = ruleEditor()?.querySelector('.cm-content')
    if (!(content instanceof HTMLElement)) throw new Error('CSS editor missing')
    const view = EditorView.findFromDOM(content)
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
    await settle(0)
  })

  const card = (onSaveRaw: (rule: ParsedRule, css: string) => Promise<{ ok: boolean; path: string | null; before: string; after: string; companion: null }>, selected: ParsedRule | null = rule) =>
    React.createElement(StyleCard, {
      snapshot: undefined,
      selectedNames: [],
      selectedSelector: '.card',
      activePicked: true,
      onSelectNames: () => {},
      resolved: resolved(selected),
      contexts: [],
      contextInfos: [],
      context: '',
      onContext: () => {},
      onAddQuery: () => {},
      onRenameQuery: () => {},
      queryUses: new Map(),
      sourceLabel: 'Styles',
      querySuggestions: [],
      selectors: [],
      suggestions: [],
      activeSelector: '.card',
      editSelector: '.card',
      onSelectActive: () => {},
      onDeselect: () => {},
      onAddSelector: () => {},
      sourceValue: 'sheet',
      sourceOptions: [{ value: 'sheet', label: 'Styles' }],
      onSourceChange: () => {},
      sourceNote: null,
      nativeStyleName: null,
      loading: false,
      resolving: false,
      busy: false,
      pending: false,
      setProp: () => {},
      clearProp: () => {},
      patchProps: () => {},
      liveSetProp: () => {},
      onSelectSelector: () => {},
      onAdd: () => {},
      onSaveRaw,
      onRemoveRule: () => {},
      sourceSel: null,
      editingBreakpoint: DEFAULT_BREAKPOINTS[0].id,
      effectiveSource: 'embed',
      embedList: [],
    })

  test('starts on Tokens with the declaration stack', async () => {
    await render(card(vi.fn(async () => ({ ok: true, path: null, before: '', after: '', companion: null }))))
    expect(currentView()).toBe('tokens')
    expect(host.querySelector('.embed-editor_decls')).not.toBeNull()
  })

  test('CSS shows the selected rule and hides the declaration stack', async () => {
    await render(card(vi.fn(async () => ({ ok: true, path: null, before: '', after: '', companion: null }))))
    await switchView('css')
    expect(currentView()).toBe('css')
    expect(host.querySelector('.embed-editor_decls')).toBeNull()
    expect(editorText()).toContain('color: red')
  })

  test('leaving CSS saves a changed draft and returns to the declaration stack', async () => {
    const onSaveRaw = vi.fn(async () => ({ ok: true, path: null, before: '', after: '', companion: null }))
    const edited = '.card {\n  color: blue;\n}'
    await render(card(onSaveRaw))
    await switchView('css')
    await replaceEditor(edited)
    await switchView('tokens')
    expect(onSaveRaw).toHaveBeenCalledWith(rule, edited, true)
    expect(currentView()).toBe('tokens')
    expect(host.querySelector('.embed-editor_decls')).not.toBeNull()
    expect(ruleEditor()).toBeNull()
  })

  test('a rejected save stays on the CSS editor', async () => {
    const onSaveRaw = vi.fn(async () => ({ ok: false, path: null, before: '', after: '', companion: null }))
    const edited = '.card {\n  color: blue;\n}'
    await render(card(onSaveRaw))
    await switchView('css')
    await replaceEditor(edited)
    await switchView('tokens')
    expect(onSaveRaw).toHaveBeenCalledWith(rule, edited, true)
    expect(currentView()).toBe('css')
    expect(host.querySelector('.embed-editor_decls')).toBeNull()
    expect(editorText()).toContain('color: blue')
  })
})
