/** @vitest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, test } from 'vitest'
import { StyleHonestyLegend } from '../src/style-panel/StyleHonestyLegend'

let root: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  act(() => { root?.unmount() })
  host?.remove()
  root = null
  host = null
})

function mount(open: boolean, onToggle = () => {}) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => {
    root!.render(<StyleHonestyLegend open={open} onToggle={onToggle} />)
  })
  return host
}

describe('StyleHonestyLegend (#800)', () => {
  test('toggle names the legend and closed state hides the panel', () => {
    const el = mount(false)
    const btn = el.querySelector('button[aria-label="Style signal legend"]')
    expect(btn).toBeTruthy()
    expect(btn?.getAttribute('aria-expanded')).toBe('false')
    expect(el.querySelector('.embed-editor_honesty-legend')).toBeNull()
  })

  test('open legend distinguishes blue, orange, and magenta', () => {
    const el = mount(true)
    const text = el.querySelector('.embed-editor_honesty-legend')?.textContent ?? ''
    expect(text).toMatch(/Blue/)
    expect(text).toMatch(/picked selector/i)
    expect(text).toMatch(/Orange/)
    expect(text).toMatch(/inherited from a wider breakpoint/i)
    expect(text).toMatch(/Magenta/)
    expect(text).toMatch(/Canvas or property-row dots/i)
    expect(el.querySelector('.embed-editor_honesty-swatch.is-blue')).toBeTruthy()
    expect(el.querySelector('.embed-editor_honesty-swatch.is-orange')).toBeTruthy()
    expect(el.querySelector('.embed-editor_honesty-swatch.is-magenta')).toBeTruthy()
  })
})
