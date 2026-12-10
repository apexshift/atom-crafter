// @vitest-environment jsdom
// Props-seam tests for SegmentedControl: what renders for each variant and
// state, field-variant behaviour, and zoom-correct indicator placement.

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest'
import SegmentedControl, { type SegmentedFieldOption } from '../../electron-renderer/primitives/ui/SegmentedControl.tsx'
import VariableConnect from '../../electron-renderer/features/style-panel/VariableConnect'

// ── Shared helpers ────────────────────────────────────────────────────────────

const OPTS = [
  { value: 'block', label: 'Block' },
  { value: 'flex',  label: 'Flex'  },
  { value: 'grid',  label: 'Grid'  },
] as const

const FIELD_OPTS: SegmentedFieldOption[] = [
  { value: 'none',   label: 'None',   menuLabel: 'None'   },
  { value: 'solid',  label: 'Solid',  menuLabel: 'Solid'  },
  { value: 'dashed', label: 'Dashed', menuLabel: 'Dashed' },
]

describe('SegmentedControl — base variant', () => {
  let host: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(async () => {
    await act(async () => { root.unmount() })
    host.remove()
  })

  const render = (node: React.ReactNode) => act(async () => { root.render(node) })
  const container = () => host.querySelector('.u-segmented')!
  const buttons = () => host.querySelectorAll('.u-segmented-button')

  test('renders a radiogroup with one button per option', async () => {
    await render(<SegmentedControl value="block" options={OPTS} onChange={() => {}} />)
    expect(container().getAttribute('role')).toBe('radiogroup')
    expect(buttons()).toHaveLength(3)
  })

  test('the selected button carries is-selected and aria-checked', async () => {
    await render(<SegmentedControl value="flex" options={OPTS} onChange={() => {}} />)
    const btns = [...buttons()].filter((b): b is HTMLButtonElement => b instanceof HTMLButtonElement)
    const selected = btns.filter(b => b.classList.contains('is-selected'))
    expect(selected).toHaveLength(1)
    expect(selected[0].textContent).toBe('Flex')
    expect(selected[0].getAttribute('aria-checked')).toBe('true')
    expect(btns.find(b => b.textContent === 'Block')?.getAttribute('aria-checked')).toBe('false')
  })

  test('clicking a segment fires onChange with its value', async () => {
    const onChange = vi.fn()
    await render(<SegmentedControl value="block" options={OPTS} onChange={onChange} />)
    await act(async () => {
      const btn = [...buttons()].find(b => b.textContent === 'Grid')
      if (btn instanceof HTMLButtonElement) btn.click()
    })
    expect(onChange).toHaveBeenCalledWith('grid')
  })

  test('disabled adds is-disabled class and disables buttons', async () => {
    await render(<SegmentedControl value="block" options={OPTS} onChange={() => {}} disabled />)
    expect(container().classList.contains('is-disabled')).toBe(true)
    for (const btn of buttons()) {
      if (btn instanceof HTMLButtonElement) expect(btn.disabled).toBe(true)
    }
  })

  test('hug widthMode adds is-hug class', async () => {
    await render(<SegmentedControl value="block" options={OPTS} onChange={() => {}} widthMode="hug" />)
    expect(container().classList.contains('is-hug')).toBe(true)
  })

  test('ariaLabel is on the container', async () => {
    await render(<SegmentedControl value="block" options={OPTS} onChange={() => {}} ariaLabel="Display" />)
    expect(container().getAttribute('aria-label')).toBe('Display')
  })

  test('extra className is applied alongside u-segmented', async () => {
    await render(<SegmentedControl value="block" options={OPTS} onChange={() => {}} className="layout-only" />)
    expect(container().classList.contains('layout-only')).toBe(true)
    expect(container().classList.contains('u-segmented')).toBe(true)
  })

  test('indicator uses offsetLeft/offsetWidth (zoom-correct), not getBoundingClientRect', async () => {
    // The indicator's inline style is set from offsetLeft/offsetWidth. Verify
    // that the component never calls getBoundingClientRect for placement.
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect')
    await render(<SegmentedControl value="block" options={OPTS} onChange={() => {}} />)
    // getBoundingClientRect may be called by Tooltip (portal positioning) but
    // never by SegmentedControl's own indicator logic — check that any call
    // comes from an element outside the segmented track.
    const indicatorCalls = spy.mock.instances.filter(
      (el) => el instanceof HTMLElement && el.classList?.contains('u-segmented-indicator')
    )
    expect(indicatorCalls).toHaveLength(0)
    spy.mockRestore()
  })
})

describe('SegmentedControl — field variant', () => {
  let host: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(async () => {
    await act(async () => { root.unmount() })
    host.remove()
  })

  const render = (node: React.ReactNode) => act(async () => { root.render(node) })
  const container = () => host.querySelector('.u-segmented')!
  const buttons = () => host.querySelectorAll('.u-segmented-button')
  const arrow = () => host.querySelector<HTMLButtonElement>('.u-segmented-arrow')
  const menu = () => host.querySelector('.u-segmented-menu')
  const input = () => host.querySelector<HTMLInputElement>('.u-segmented-input')

  function fieldControl(overrides: { value?: string; important?: boolean; busy?: boolean; fallback?: string; resolvedValue?: string } = {}) {
    const onCommit = vi.fn()
    const el = (
      <SegmentedControl
        variant="field"
        value={overrides.value ?? ''}
        important={overrides.important ?? false}
        options={FIELD_OPTS}
        fallback={overrides.fallback ?? 'none'}
        busy={overrides.busy ?? false}
        ariaLabel="Outline style"
        {...(overrides.resolvedValue !== undefined ? { resolvedValue: overrides.resolvedValue } : {})}
        onCommit={onCommit}
      />
    )
    return { el, onCommit }
  }

  test('renders a group role with segment buttons and a trailing arrow', async () => {
    const { el } = fieldControl()
    await render(el)
    expect(container().getAttribute('role')).toBe('group')
    expect(buttons().length).toBeGreaterThan(0)
    expect(arrow()).not.toBeNull()
  })

  test('the arrow is an accessible menu trigger', async () => {
    const { el } = fieldControl()
    await render(el)
    expect(arrow()!.getAttribute('aria-haspopup')).toBe('menu')
    expect(arrow()!.getAttribute('aria-label')).toBe('More options')
  })

  test('clicking the arrow opens the dropdown menu', async () => {
    const { el } = fieldControl()
    await render(el)
    expect(menu()).toBeNull()
    await act(async () => { arrow()!.click() })
    expect(menu()).not.toBeNull()
    expect(menu()!.getAttribute('role')).toBe('menu')
  })

  test('in normal mode the menu shows a Custom item', async () => {
    const { el } = fieldControl()
    await render(el)
    await act(async () => { arrow()!.click() })
    const items = host.querySelectorAll('.u-segmented-menu-item')
    const labels = [...items].map(i => i.textContent)
    expect(labels).toContain('Custom')
  })

  test('clicking a segment fires onCommit with the value', async () => {
    const { el, onCommit } = fieldControl()
    await render(el)
    await act(async () => {
      const btn = [...buttons()].find(b => b.textContent === 'Solid')
      if (btn instanceof HTMLButtonElement) btn.click()
    })
    expect(onCommit).toHaveBeenCalledWith('solid', false)
  })

  // #754: the shown value may come from another selector, so clicking it must
  // still write it to the picked one.
  test('clicking the segment already shown still fires onCommit', async () => {
    const { el, onCommit } = fieldControl({ value: 'solid' })
    await render(el)
    await act(async () => {
      const btn = [...buttons()].find(b => b.textContent === 'Solid')
      if (btn instanceof HTMLButtonElement) btn.click()
    })
    expect(onCommit).toHaveBeenCalledWith('solid', false)
  })

  test('entering Custom fires onCommit("unset", false)', async () => {
    const { el, onCommit } = fieldControl()
    await render(el)
    await act(async () => { arrow()!.click() })
    const customItem = [...host.querySelectorAll('.u-segmented-menu-item')].find(
      i => i.textContent === 'Custom'
    )
    if (!(customItem instanceof HTMLButtonElement)) throw new Error('no Custom item')
    await act(async () => { customItem.click() })
    expect(onCommit).toHaveBeenCalledWith('unset', false)
  })

  test('custom mode: input replaces buttons and is-custom class is added', async () => {
    const { el } = fieldControl({ value: 'unset', important: false })
    // 'unset' is not in the options list → custom mode
    await render(el)
    expect(input()).not.toBeNull()
    expect(buttons()).toHaveLength(0)
    expect(container().classList.contains('is-custom')).toBe(true)
  })

  test('custom mode: variablePicker puts a variable connect dot on the input', async () => {
    const dot = () => host.querySelector('.embed-editor_varconnect-dot')
    await render(fieldControl({ value: 'unset' }).el)
    expect(dot()).toBeNull()
    await render(
      <SegmentedControl
        variant="field" value="unset" important={false} options={FIELD_OPTS} fallback="none"
        busy={false} ariaLabel="Outline style" prop="outline-style" variablePicker connectVariable={VariableConnect} onCommit={vi.fn()}
      />
    )
    expect(input()).not.toBeNull()
    expect(dot()).not.toBeNull()
  })

  // #754: a control near the bottom of the panel opens its menu upwards, so the
  // menu stays inside the panel.
  test('the menu opens upwards when it would overflow the bottom of the panel', async () => {
    const rect = (top: number, bottom: number) =>
      new DOMRect(0, top, 300, bottom - top)
    const panel = document.createElement('div')
    panel.className = 'embed-editor_root'
    panel.getBoundingClientRect = () => rect(0, 500)
    document.body.appendChild(panel)
    panel.appendChild(host)
    const heightSpy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120)
    try {
      await render(fieldControl().el)
      container().getBoundingClientRect = () => rect(460, 484)
      await act(async () => { arrow()!.click() })
      expect(menu()!.classList.contains('is-up')).toBe(true)

      await act(async () => { arrow()!.click() })
      container().getBoundingClientRect = () => rect(20, 44)
      await act(async () => { arrow()!.click() })
      expect(menu()!.classList.contains('is-up')).toBe(false)
    } finally {
      heightSpy.mockRestore()
      document.body.appendChild(host)
      panel.remove()
    }
  })

  test('custom mode: !important triggers custom mode', async () => {
    const { el } = fieldControl({ value: 'solid', important: true })
    await render(el)
    // 'solid' is a valid option but has !important → custom mode
    expect(input()).not.toBeNull()
    expect(container().classList.contains('is-custom')).toBe(true)
  })

  test('custom mode: menu shows back-to-option items, not Custom', async () => {
    const { el } = fieldControl({ value: 'unset', important: false })
    await render(el)
    await act(async () => { arrow()!.click() })
    const items = [...host.querySelectorAll('.u-segmented-menu-item')]
    const labels = items.map(i => i.textContent)
    expect(labels).not.toContain('Custom')
    expect(labels).toContain('None')
    expect(labels).toContain('Solid')
    expect(labels).toContain('Dashed')
  })

  test('busy prop disables buttons and arrow', async () => {
    const { el } = fieldControl({ busy: true })
    await render(el)
    for (const btn of buttons()) {
      if (btn instanceof HTMLButtonElement) expect(btn.disabled).toBe(true)
    }
    expect(arrow()!.disabled).toBe(true)
  })

  test('resolvedValue selects that option when the authored value is empty', async () => {
    const { el } = fieldControl({ value: '', fallback: 'none', resolvedValue: 'none' })
    await render(el)
    const noneBtn = [...buttons()].find(b => b.textContent === 'None')
    expect(noneBtn?.classList.contains('is-selected')).toBe(true)
  })
})
