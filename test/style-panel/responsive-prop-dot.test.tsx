/** @vitest-environment jsdom */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { ResponsivePropDot } from '../../electron-renderer/features/style-panel/components/ResponsivePropDot'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore'

let root: Root | null = null
let host: HTMLDivElement | null = null

beforeEach(() => {
  useStyleStore.getState().setDifferingProperties([])
})

afterEach(() => {
  act(() => { root?.unmount() })
  host?.remove()
  root = null
  host = null
  useStyleStore.getState().setDifferingProperties([])
})

function mount(props: readonly string[]) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => { root!.render(<ResponsivePropDot props={props} />) })
  return host
}

describe('ResponsivePropDot (#801)', () => {
  test('renders magenta cue when the property differs across breakpoints', () => {
    useStyleStore.getState().setDifferingProperties(['width'])
    const el = mount(['width'])
    const dot = el.querySelector('.section-block-dot.is-responsive')
    expect(dot).toBeTruthy()
    expect(dot?.getAttribute('aria-label')).toMatch(/Differs at another breakpoint/i)
  })

  test('stays hidden when the property does not differ', () => {
    useStyleStore.getState().setDifferingProperties(['color'])
    const el = mount(['width'])
    expect(el.querySelector('.section-block-dot.is-responsive')).toBeNull()
  })
})
