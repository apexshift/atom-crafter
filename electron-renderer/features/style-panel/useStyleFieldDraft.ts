// consumer: style-panel value fields. A focused field keeps the text being
// typed. An undo or redo step replaces that draft with the style surface.

import { useState } from 'react'
import { useStyleStore } from './useStyleStore'

// Set on the field that is about to lose focus to the variable chooser.
// The blur that follows is the chooser opening, not the author leaving the field.
export function markChooserHold(el: HTMLElement | null | undefined): void {
  if (el) el.dataset.chooserHold = '1'
}

/** True when this blur is the chooser taking focus. The hold is consumed. */
export function consumeChooserHold(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement) || el.dataset.chooserHold !== '1') return false
  delete el.dataset.chooserHold
  return true
}

export function useStyleFieldDraft(
  focused: { current: boolean },
  external: string,
  setDraft: (value: string) => void,
): void {
  const historyTick = useStyleStore((s) => s.historyTick)
  // A step can land before the style surface has re-read. Accept the value
  // already in hand, and the next one, so the late read still replaces the draft.
  const [seen, setSeen] = useState({ external, historyTick, pending: 0 })

  if (seen.external !== external || seen.historyTick !== historyTick) {
    let pending = seen.historyTick !== historyTick ? 2 : seen.pending
    if (!focused.current) {
      setDraft(external)
      pending = 0
    } else if (pending > 0) {
      setDraft(external)
      pending -= 1
    }
    setSeen({ external, historyTick, pending })
  }
}
