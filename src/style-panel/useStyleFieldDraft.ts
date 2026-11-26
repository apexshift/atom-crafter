// consumer: style-panel value fields. A focused field keeps the text being
// typed. An undo or redo step replaces that draft with the style surface.

import { useEffect, useRef } from 'react'
import { useStyleStore } from './useStyleStore'

export function useStyleFieldDraft(
  focused: { current: boolean },
  external: string,
  setDraft: (value: string) => void,
): void {
  const historyTick = useStyleStore((s) => s.historyTick)
  const tickSeen = useRef(historyTick)
  // A step can land before the style surface has re-read. Accept the value
  // already in hand, and the next one, so the late read still replaces the draft.
  const pending = useRef(0)

  useEffect(() => {
    if (!focused.current) {
      setDraft(external)
      tickSeen.current = historyTick
      pending.current = 0
      return
    }
    if (historyTick !== tickSeen.current) {
      tickSeen.current = historyTick
      pending.current = 2
    }
    if (pending.current === 0) return
    setDraft(external)
    pending.current -= 1
  }, [external, focused, historyTick, setDraft])
}
