import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  COMMIT_SETTLE_MS,
  WRITE_THROTTLE_MS,
  createClipPathWriter,
} from '../../electron-renderer/features/style-panel/clip-path/write'

function sinks(initial: string | null = null) {
  const calls: string[] = []
  const writer = createClipPathWriter({
    preview: (value) => calls.push(`preview ${value}`),
    commit: (value) => calls.push(`commit ${value}`),
    clear: () => calls.push('clear'),
    initial,
  })
  return { calls, writer }
}

describe('clip-path writer', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('commits a shape picked just before the editor closes', () => {
    const { calls, writer } = sinks('circle(42% at 50% 50%)')
    writer.request('ellipse(40% 30% at 50% 50%)')
    writer.flush()
    vi.runAllTimers()
    expect(calls).toEqual(['commit ellipse(40% 30% at 50% 50%)'])
  })

  it('previews a burst once per window and commits its last value once it settles', () => {
    const { calls, writer } = sinks()
    writer.request('circle(10% at 50% 50%)')
    writer.request('circle(20% at 50% 50%)')
    vi.advanceTimersByTime(WRITE_THROTTLE_MS)
    writer.request('circle(30% at 50% 50%)')
    vi.advanceTimersByTime(WRITE_THROTTLE_MS)
    expect(calls).toEqual(['preview circle(20% at 50% 50%)', 'preview circle(30% at 50% 50%)'])
    vi.advanceTimersByTime(COMMIT_SETTLE_MS)
    expect(calls.slice(2)).toEqual(['commit circle(30% at 50% 50%)'])
    writer.flush()
    expect(calls).toHaveLength(3)
  })

  it('writes nothing when the editor opens and closes on its starting value', () => {
    const { calls, writer } = sinks('circle(42% at 50% 50%)')
    writer.request('circle(42% at 50% 50%)')
    writer.flush()
    vi.runAllTimers()
    expect(calls).toEqual([])
  })

  it('clears instead of committing none, and a close does not write it twice', () => {
    const { calls, writer } = sinks('circle(42% at 50% 50%)')
    writer.request('none')
    vi.advanceTimersByTime(WRITE_THROTTLE_MS)
    writer.flush()
    vi.runAllTimers()
    expect(calls).toEqual(['clear'])
  })

  it('clears on close when none was picked inside the throttle window', () => {
    const { calls, writer } = sinks('circle(42% at 50% 50%)')
    writer.request('none')
    writer.flush()
    vi.runAllTimers()
    expect(calls).toEqual(['clear'])
  })
})
