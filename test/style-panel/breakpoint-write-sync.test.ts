// Canvas breakpoint buttons must drive the style panel's edit context (#213).
// Clicking Tablet on the canvas and then editing a property must write into
// that breakpoint's @media — not Base — or every width shows the same value.

import React from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { afterEach, describe, expect, test } from 'vitest'
import postcss from 'postcss'
import EmbedEditor from '../../electron-renderer/features/style-panel/EmbedEditor.tsx'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts'
import { breakpointDefsFrom, mediaParamsForBreakpoint, panelContextKeyForBreakpoint } from '../../electron-renderer/features/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'

const DEFAULT_DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS)
import { writeModelValue, readModelFromRoot, getModelValue } from '../../electron-renderer/features/style-panel/lib/style-model'
import { bp } from '../helpers/breakpoints'

const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })

describe('panelContextKeyForBreakpoint — canvas id → panel context key', () => {
  test('base maps to Base (empty key); every other id maps to bp:<id>', () => {
    expect(panelContextKeyForBreakpoint(bp('desktop'), DEFAULT_DEFS)).toBe('')
    expect(panelContextKeyForBreakpoint(bp('tablet'), DEFAULT_DEFS)).toBe('bp:tablet')
    expect(panelContextKeyForBreakpoint(bp('mobile-portrait'), DEFAULT_DEFS)).toBe('bp:mobile-portrait')
  })
})

describe('writeModelValue at a non-base breakpoint', () => {
  test('leaves the base rule and adds a tablet @media override', () => {
    const root = postcss.parse('.card { width: 400px; }')
    writeModelValue(root, '.card', bp('tablet'), '', 'width', { value: '200px', important: false }, DEFAULT_DEFS)
    const css = root.toString()
    expect(css).toContain('width: 400px')
    expect(css).toContain(`@media ${mediaParamsForBreakpoint(bp('tablet'), DEFAULT_DEFS)}`)
    expect(getModelValue(readModelFromRoot(root, DEFAULT_DEFS), '.card', bp('tablet'), '', 'width')).toEqual({
      value: '200px',
      important: false,
    })
  })
})

describe('canvas active breakpoint → panel edit context', () => {
  test('switching the canvas to tablet selects the tablet context in the panel', async () => {
    const CSS = `.card { width: 400px; }`
    const FILE = { rel: 'src/styles/main-bpsync.css', name: 'main-bpsync.css', path: '/p/src/styles/main-bpsync.css', size: 10 }
    vi.stubGlobal('bridge', {
      listStyleFiles: async () => ({ files: [FILE] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      listAssets: async () => ({ entries: [] }),
      readStyleFile: async () => ({ css: CSS }),
      writeStyleFile: async () => ({ ok: true }),
    })
    useStyleStore.getState().setHostData({
      projectPath: '/p',
      nodes: [{ id: 'n-bpsync', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'card' } } }],
      selectedId: 'n-bpsync',
      activeBreakpoint: bp('desktop'),
      breakpoints: DEFAULT_BREAKPOINTS,
      files: [FILE],
      astroFiles: [],
      renderedClasses: ['card'],
    })
    useStyleStore.getState().setHostCallbacks({ pathOf: () => '0.1' })

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    await act(async () => { root.render(React.createElement(EmbedEditor)) })
    await wait(700)

    const contextTrigger = () =>
      [...host.querySelectorAll('button')].find((b) => /Base|Tablet|Desktop|Mobile/i.test(b.textContent || ''))

    expect(contextTrigger()?.textContent, 'panel starts on Base').toMatch(/Base/i)

    await act(async () => {
      useStyleStore.getState().setHostData({ activeBreakpoint: bp('tablet') })
      await wait(200)
    })

    expect(
      contextTrigger()?.textContent,
      'canvas tablet must select the tablet edit context — otherwise writes land on Base',
    ).toMatch(/Tablet/i)

    await act(async () => { root.unmount() })
    host.remove()
  })
})
