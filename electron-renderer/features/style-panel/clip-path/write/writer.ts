// consumer: ClipPath view (via ./index) — the throttled clip-path write sink.
import { delay, type Cancel } from '../../../../framework'
import { isNoneClipPathValue } from '../css'

export const WRITE_THROTTLE_MS = 60
export const COMMIT_SETTLE_MS = 350

export type ClipPathWriterOptions = {
  preview: (value: string) => void
  commit: (value: string) => void
  clear: () => void
  /** Called after each write with the value just written. */
  onWritten?: (value: string) => void
  /** The value already on the target, so opening the editor writes nothing. */
  initial?: string | null
  throttleMs?: number
  settleMs?: number
}

export type ClipPathWriter = {
  /** Queue `value` for writing; a no-op when it is already the written value. */
  request: (value: string) => void
  /** Clear the target now, dropping any queued write. */
  clearNow: () => void
  flush: () => void
}

export function createClipPathWriter({
  preview,
  commit,
  clear,
  onWritten,
  initial = null,
  throttleMs = WRITE_THROTTLE_MS,
  settleMs = COMMIT_SETTLE_MS,
}: ClipPathWriterOptions): ClipPathWriter {
  let previewed: string | null = initial
  let committed: string | null = initial
  let latest: string | null = initial
  let cancelPreview: Cancel | null = null
  let cancelSettle: Cancel | null = null

  const stop = () => {
    cancelPreview?.()
    cancelPreview = null
    cancelSettle?.()
    cancelSettle = null
  }

  const write = (value: string, sink: (value: string) => void) => {
    try {
      sink(value)
      onWritten?.(value)
      return true
    } catch {
      return false
    }
  }

  const settle = () => {
    cancelSettle = null
    const value = latest
    if (value === null || value === committed) return
    if (write(value, isNoneClipPathValue(value) ? () => clear() : commit)) {
      committed = value
      previewed = value
    }
  }

  const showPreview = () => {
    cancelPreview = null
    const value = latest
    if (value === null || value === previewed) return
    if (isNoneClipPathValue(value)) { settle(); return }
    if (write(value, preview)) previewed = value
    if (latest !== value && latest !== previewed) cancelPreview = delay(showPreview, throttleMs)
  }

  return {
    request(value) {
      latest = value
      cancelSettle?.()
      cancelSettle = value === committed ? null : delay(settle, settleMs)
      if (value === previewed || cancelPreview !== null) return
      cancelPreview = delay(showPreview, throttleMs)
    },
    clearNow() {
      stop()
      clear()
      previewed = null
      committed = null
      latest = null
    },
    flush() {
      stop()
      settle()
    },
  }
}
