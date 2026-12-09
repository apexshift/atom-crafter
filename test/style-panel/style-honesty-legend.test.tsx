/** @vitest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, test } from 'vitest'
import { StyleHonestyLegend } from '../../electron-renderer/features/style-panel/StyleHonestyLegend'

let root: Root | null = null
let host: HTMLDivElement | null = null

afterEach(() => {
  act(() => { root?.unmount() })
  host?.remove()
  root = null
  host = null
  document.querySelectorAll('.embed-editor_honesty-legend').forEach((el) => el.remove())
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
    const btn = el.querySelector('button[aria-label="What the style colors mean"]')
    expect(btn).toBeTruthy()
    expect(btn?.getAttribute('aria-expanded')).toBe('false')
    expect(btn?.textContent).toMatch(/Signals/)
    expect(document.querySelector('.embed-editor_honesty-legend')).toBeNull()
  })

  test('open legend teaches plain-language meaning for each color cue', () => {
    mount(true)
    const legend = document.querySelector('.embed-editor_honesty-legend')
    expect(legend).toBeTruthy()
    const text = legend?.textContent ?? ''
    expect(text).toMatch(/What the colors mean/)
    expect(text).toMatch(/Set here/)
    expect(text).toMatch(/screen size you're on/)
    expect(text).toMatch(/From elsewhere/)
    expect(text).toMatch(/Click the label to see where/)
    expect(text).toMatch(/Different on another size/)
    expect(text).toMatch(/pink dot/i)
    expect(legend?.querySelector('.embed-editor_honesty-swatch.is-blue')).toBeTruthy()
    expect(legend?.querySelector('.embed-editor_honesty-swatch.is-orange')).toBeTruthy()
    expect(legend?.querySelector('.embed-editor_honesty-swatch.is-magenta')).toBeTruthy()
    expect(legend?.querySelectorAll('.embed-editor_honesty-example').length).toBe(3)
    expect(legend?.querySelector('.u-field-label.is-active')).toBeTruthy()
    expect(legend?.querySelector('.embed-editor_prop-orange')).toBeTruthy()
    expect(legend?.querySelector('.section-block-dot.is-responsive')).toBeTruthy()
  })
})
