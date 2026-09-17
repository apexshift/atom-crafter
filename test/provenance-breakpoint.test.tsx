// ProvenanceList extended with breakpoint as a third contributor origin (#213).
// Each own-value breakpoint is a named row; clicking one jumps the panel there.

import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import ProvenanceList from '../src/style-panel/ProvenanceList'
import ResponsiveControlIndicator, { ResponsiveIndicatorContext } from '../src/style-panel/ResponsiveIndicator'
import {
  breakpointValuesFor,
  type BreakpointReading,
} from '../src/style-panel/lib/responsive-indicator'
import type { Contributor } from '../src/style-panel/lib/resolved'

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

const val = (value: string) => ({ value, important: false })
function reading(partial: Partial<BreakpointReading> & Pick<BreakpointReading, 'breakpoint' | 'label' | 'contextKey'>): BreakpointReading {
  return { displayed: null, own: false, ...partial }
}

const embedRow: Contributor = {
  selectorText: '.card',
  value: 'red',
  important: false,
  specificity: [0, 1, 0],
  order: 0,
  ruleId: 'e1',
  origin: 'embed',
  isSelected: true,
  editing: true,
  winning: true,
  complexOnly: false,
}

describe('ProvenanceList — breakpoint origin rows', () => {
  let host: HTMLDivElement
  let root: Root
  let jumps: string[]

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    jumps = []
  })

  afterEach(() => {
    root.unmount()
    host.remove()
  })

  test('names each breakpoint that authored a value, and a click jumps the panel there', async () => {
    const values = breakpointValuesFor('', [
      reading({ breakpoint: 'desktop', label: 'Desktop', contextKey: '', displayed: val('red'), own: true }),
      reading({ breakpoint: 'tablet', label: 'Tablet portrait', contextKey: 'bp:tablet', displayed: val('blue'), own: true }),
    ])
    await act(async () => {
      root.render(
        <ResponsiveIndicatorContext.Provider value={{
          valuesFor: (prop) => (prop === 'color' ? values : []),
          displayedFor: (prop) => (prop === 'color' ? val('red') : null),
          contributorsFor: () => [],
          jump: (key) => { jumps.push(key) },
          selectSelector: () => {},
        }}>
          <ProvenanceList contributors={[embedRow]} prop="color" onSelect={() => {}} />
        </ResponsiveIndicatorContext.Provider>,
      )
      await settle(0)
    })

    const text = host.textContent ?? ''
    expect(text).toContain('Desktop')
    expect(text).toContain('Tablet portrait')
    expect(text).toContain('blue')

    const tabletRow = [...host.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('Tablet portrait'))
    expect(tabletRow).toBeTruthy()
    await act(async () => { tabletRow!.click() })
    expect(jumps).toEqual(['bp:tablet'])
  })
})

describe('ResponsiveControlIndicator — the magenta section-block-dot', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    root.unmount()
    host.remove()
  })

  const differing = breakpointValuesFor('', [
    reading({ breakpoint: 'desktop', label: 'Desktop', contextKey: '', displayed: val('red'), own: true }),
    reading({ breakpoint: 'tablet', label: 'Tablet portrait', contextKey: 'bp:tablet', displayed: val('blue'), own: true }),
  ])
  const matching = breakpointValuesFor('', [
    reading({ breakpoint: 'desktop', label: 'Desktop', contextKey: '', displayed: val('red'), own: true }),
    reading({ breakpoint: 'tablet', label: 'Tablet portrait', contextKey: 'bp:tablet', displayed: val('red'), own: false }),
  ])

  const mount = async (values: typeof differing, displayed = val('red')) => {
    await act(async () => {
      root.render(
        <ResponsiveIndicatorContext.Provider value={{
          valuesFor: () => values,
          displayedFor: () => displayed,
          contributorsFor: () => [],
          jump: () => {},
          selectSelector: () => {},
        }}>
          <ResponsiveControlIndicator prop="color" />
        </ResponsiveIndicatorContext.Provider>,
      )
      await settle(0)
    })
  }

  test('the dot appears only when another breakpoint would render differently', async () => {
    await mount(differing)
    const dot = host.querySelector('.section-block-dot.is-responsive') as HTMLElement | null
    expect(dot).toBeTruthy()
    expect(dot!.classList.contains('is-own')).toBe(false)

    await mount(matching)
    expect(host.querySelector('.section-block-dot.is-responsive')).toBeNull()
  })

  test('clicking the dot opens provenance with the breakpoint that differs', async () => {
    await mount(differing)
    const dot = host.querySelector('.section-block-dot.is-responsive') as HTMLButtonElement
    await act(async () => { dot.click(); await settle(0) })
    const pop = document.querySelector('.embed-editor_provenance')
    expect(pop).toBeTruthy()
    expect(pop!.textContent).toContain('Tablet portrait')
    expect(pop!.textContent).toContain('blue')
  })

  test('an icon-only control positions the dot as an overlay', async () => {
    await mount(differing)
    await act(async () => {
      root.render(
        <ResponsiveIndicatorContext.Provider value={{
          valuesFor: () => differing,
          displayedFor: () => val('red'),
          contributorsFor: () => [],
          jump: () => {},
          selectSelector: () => {},
        }}>
          <span className="responsive-indicator-host">
            <ResponsiveControlIndicator prop="color" placement="overlay" />
          </span>
        </ResponsiveIndicatorContext.Provider>,
      )
      await settle(0)
    })
    const dot = host.querySelector('.section-block-dot.is-responsive') as HTMLElement
    expect(dot.classList.contains('is-overlay')).toBe(true)
  })
})
