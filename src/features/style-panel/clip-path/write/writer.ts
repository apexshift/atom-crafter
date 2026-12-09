// consumer: ClipPath view (via ./index) — the throttled clip-path write sink.
import { isNoneClipPathValue } from '../css'

// Throttled clip-path write sink. The view hands it every CSS value the shape
// produces; it coalesces bursts (drags, nudges) into at most one write per
// throttle window, skips values already written, and routes `none` to clear and
// everything else to apply. Where the value lands (selector, breakpoint) and how
// it is undone belong to whoever supplies apply/clear — the style panel's
// setProp/clearProp — not to this module.

export const WRITE_THROTTLE_MS = 60

export type ClipPathWriterOptions = {
  apply: (value: string) => void
  clear: () => void
  /** Called after each write with the value just written. */
  onWritten?: (value: string) => void
  /** The value already on the target, so opening the editor writes nothing. */
  initial?: string | null
  throttleMs?: number
}

export type ClipPathWriter = {
  /** Queue `value` for writing; a no-op when it is already the written value. */
  request: (value: string) => void
  /** Clear the target now, dropping any queued write. */
  clearNow: () => void
  /** Drop any queued write (e.g. on unmount). */
  dispose: () => void
}

export function createClipPathWriter({
  apply,
  clear,
  onWritten,
  initial = null,
  throttleMs = WRITE_THROTTLE_MS,
}: ClipPathWriterOptions): ClipPathWriter {
  let lastWritten: string | null = initial
  let latest: string | null = initial
  let timer: ReturnType<typeof setTimeout> | null = null

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  const flush = () => {
    timer = null
    const value = latest
    if (value === null || value === lastWritten) return
    try {
      if (isNoneClipPathValue(value)) clear()
      else apply(value)
      lastWritten = value
      onWritten?.(value)
    } catch { /* target write failed — left unwritten so the next request retries */ }
    // A newer value arrived during this write: write it next window.
    if (latest !== value && latest !== lastWritten) timer = setTimeout(flush, throttleMs)
  }

  return {
    request(value) {
      latest = value
      if (value === lastWritten || timer !== null) return
      timer = setTimeout(flush, throttleMs)
    },
    clearNow() {
      cancel()
      clear()
      lastWritten = null
      latest = null
    },
    dispose: cancel,
  }
}
