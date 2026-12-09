// Replacing a field with the chooser prefix and pressing "(" opens the picker.
// That open is not a commit: the stylesheet value stays, and an empty strip
// does not clear the property.

import React from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { LiveInput } from '../../electron-renderer/features/style-panel/TypographySection'

function setNativeValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
}

describe('opening the variable chooser', () => {
  test('replacing a color with var( keeps the committed value', async () => {
    const commits: string[] = []
    const clears: string[] = []
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(
        React.createElement(LiveInput, {
          value: '#abc',
          busy: false,
          ariaLabel: 'Color',
          className: 'u-input',
          prop: 'color',
          onCommit: (value: string) => { commits.push(value) },
          onClear: () => { clears.push('clear') },
        }),
      )
    })
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Color"]')
    expect(input, 'the color field is the input the chooser wraps').toBeTruthy()
    await act(async () => { input!.focus() })
    await act(async () => {
      setNativeValue(input!, 'var')
      input!.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      input!.dispatchEvent(new KeyboardEvent('keydown', { key: '(', bubbles: true, cancelable: true }))
    })
    await act(async () => {
      await new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()) })
    })
    expect(document.querySelector('.embed-editor_varpicker'), 'the chooser is open').toBeTruthy()
    expect(clears, 'opening does not clear the property').toEqual([])
    expect(commits, 'opening does not write the field').toEqual([])
    expect(input!.value, 'the field shows the committed color').toBe('#abc')
    await act(async () => { root.unmount() })
    host.remove()
  })
})
