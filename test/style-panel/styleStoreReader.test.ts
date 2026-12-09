// The production host reader: the style store, notifying the way the panel
// needs — never mid-render, once per burst, and only on a real change.
// Moved from style-target's "the panel hears about undo" when lib code started
// listening through the host reader instead of a module singleton (#709).

import { styleStoreReader } from '../../electron-renderer/features/style-panel/styleStoreReader'
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore'
import { bp } from '../helpers/breakpoints'

const settle = () => Promise.resolve().then(() => {})
const write = (patch: Parameters<ReturnType<typeof useStyleStore.getState>['setHostData']>[0]) =>
  useStyleStore.getState().setHostData(patch)

describe('styleStoreReader', () => {
  test('the panel hears about undo', async () => {
    let notified = 0
    const off = styleStoreReader.subscribe(() => { notified += 1 })
    const before = styleStoreReader.getState().historyTick

    write({ historyTick: before + 1 })
    expect(styleStoreReader.getState().historyTick, 'it reads back at once').toBe(before + 1)
    expect(notified, 'without calling anyone mid-render').toBe(0)
    await settle()
    expect(notified, 'moving it notifies').toBe(1)

    write({ historyTick: before + 1 })
    await settle()
    expect(notified, 'setting the same value again says nothing').toBe(1)

    off()
    write({ historyTick: before + 2 })
    await settle()
    expect(notified, 'and nothing after unsubscribing').toBe(1)
  })

  test('one burst of writes wakes a listener once', async () => {
    let notified = 0
    const off = styleStoreReader.subscribe(() => { notified += 1 })
    write({ selectedId: 'a' })
    write({ activeBreakpoint: bp('tablet') })
    write({ projectPath: '/p' })
    await settle()
    expect(notified).toBe(1)
    off()
  })
})
