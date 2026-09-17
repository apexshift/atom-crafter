// Mounted EmbedEditor — the responsive control indicator (#213).
// The spec's seam: setHost + fake window.avb, then assert the magenta
// section-block-dot appears only when another breakpoint would render
// differently, lists those breakpoints, and jumps the panel there on click.

import React from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { afterEach, describe, expect, test } from 'vitest'
import EmbedEditor from '../src/style-panel/EmbedEditor.tsx'
import { setHost } from '../src/style-panel/lib/host.ts'
import { setBreakpoints } from '../src/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS } from '../shared/breakpoints.mjs'

const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })

afterEach(() => {
  setBreakpoints(DEFAULT_BREAKPOINTS)
})

let mountSeq = 0

async function mountPanel(css: string) {
  mountSeq += 1
  const id = `n${mountSeq}`
  const file = { rel: `src/styles/main-${mountSeq}.css`, name: `main-${mountSeq}.css`, path: `/p/src/styles/main-${mountSeq}.css`, size: 10 }
  ;(window as any).avb = {
    listStyleFiles: async () => ({ files: [file] }),
    listAstroStyleFiles: async () => ({ files: [] }),
    listAssets: async () => ({ entries: [] }),
    readStyleFile: async () => ({ css }),
  }
  setHost({
    projectPath: '/p',
    nodes: [{ id, kind: 'element', name: 'div', props: { class: { type: 'string', value: 'card' } } }],
    selectedId: id,
    files: [file],
    astroFiles: [],
    renderedClasses: ['card'],
    pathOf: () => '0.1',
  } as any)

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(EmbedEditor)) })
  await wait(700)
  return { host, root }
}

function sectionNamed(host: HTMLElement, label: string) {
  return [...host.querySelectorAll('.section-block')].find(
    (b) => b.querySelector('.section-block-title')?.textContent?.trim() === label,
  )
}

async function openSize(host: HTMLElement) {
  const size = sectionNamed(host, 'Size')
  const toggle = size?.querySelector('.section-block-toggle') as HTMLElement | undefined
  if (size?.classList.contains('is-collapsed') && toggle) {
    await act(async () => { toggle.click(); await wait(120) })
  }
  return size
}

describe('responsive control indicator — mounted panel', () => {
  test('the dot appears on a control only when another breakpoint would render differently', async () => {
    const { host, root } = await mountPanel(`
.card { width: 400px; }
@media (max-width: 991px) {
  .card { width: 200px; }
}
`)
    await openSize(host)
    const width = host.querySelector('[data-prop="width"]')
    expect(width, 'the Width field is on screen').toBeTruthy()
    const label = width!.previousElementSibling
    const dot = label?.querySelector('.section-block-dot.is-responsive')
      ?? host.querySelector('.section-block-dot.is-responsive')
    expect(dot, 'a tablet override puts the magenta dot on Width').toBeTruthy()
    expect(dot!.classList.contains('is-own')).toBe(false)

    await act(async () => { root.unmount() })
    host.remove()

    const same = await mountPanel(`.card { width: 400px; }`)
    await openSize(same.host)
    expect(
      same.host.querySelector('.section-block-dot.is-responsive'),
      'the same value at every breakpoint keeps the dot off',
    ).toBeNull()
    await act(async () => { same.root.unmount() })
    same.host.remove()
  })

  test('clicking the dot lists the other breakpoint and jumps the panel there', async () => {
    const { host, root } = await mountPanel(`
.card { width: 400px; }
@media (max-width: 991px) {
  .card { width: 200px; }
}
`)
    await openSize(host)
    const dot = host.querySelector('.section-block-dot.is-responsive') as HTMLButtonElement | null
    expect(dot).toBeTruthy()
    await act(async () => { dot!.click(); await wait(80) })
    const pop = document.querySelector('.embed-editor_provenance')
    expect(pop, 'the provenance list opens').toBeTruthy()
    expect(pop!.textContent).toContain('Tablet portrait')
    expect(pop!.textContent).toContain('200px')

    const tabletRow = [...pop!.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('Tablet portrait'))
    expect(tabletRow).toBeTruthy()
    await act(async () => { tabletRow!.click(); await wait(200) })
    const context = host.querySelector('[aria-label="Style context"]')
    expect(context?.textContent, 'the panel jumps to Tablet portrait').toMatch(/Tablet/)

    await act(async () => { root.unmount() })
    host.remove()
  })

  test('an arbitrary project-owned breakpoint list drives the same indicator', async () => {
    setBreakpoints([
      { id: 'wide', label: 'Wide', maxWidth: null, base: true },
      { id: 'narrow', label: 'Narrow', maxWidth: 600 },
    ])
    const { host, root } = await mountPanel(`
.card { width: 400px; }
@media (max-width: 600px) {
  .card { width: 120px; }
}
`)
    await openSize(host)
    const dot = host.querySelector('.section-block-dot.is-responsive') as HTMLButtonElement | null
    expect(dot, 'a custom Narrow override still shows the dot').toBeTruthy()
    await act(async () => { dot!.click(); await wait(80) })
    const pop = document.querySelector('.embed-editor_provenance')
    expect(pop!.textContent).toContain('Narrow')
    expect(pop!.textContent).toContain('120px')

    await act(async () => { root.unmount() })
    host.remove()
  })
})
