// consumer: style-panel save indicator — portaled into the tool header's save slot by
// EmbedEditor.
import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import Tooltip from '../../primitives/ui/Tooltip'
import { TOOLTIP_INSTANT_DELAY } from '../../primitives/ui/tooltipTimings'
import { SpinnerIcon, CheckIcon, UnsavedIcon } from '../../primitives/icons/index.ts'

let saveSlot: HTMLElement | null = null
const saveSlotListeners = new Set<() => void>()

export function setSaveSlot(el: HTMLElement | null) {
  saveSlot = el
  for (const notify of saveSlotListeners) notify()
}

function subscribeSaveSlot(notify: () => void) {
  saveSlotListeners.add(notify)
  return () => {
    saveSlotListeners.delete(notify)
  }
}

// Header save state: spinner while writing, check when everything is saved, an
// error mark (with the reason on hover) if the last write failed, or an unsaved
// dot (reason on hover) when edits are deferred until you exit the component.
// Rendered into the tool header's accessory slot (replaces the "Pro" tag).
export function SaveIndicator({ busy, error, pending }: { busy: boolean; error: string | null; pending: string | null }) {
  const target = useSyncExternalStore(subscribeSaveSlot, () => saveSlot)
  if (!target) return null
  // Native `title` tooltips are unreliable inside the Designer iframe, so we
  // render our own hover/focus tooltip (styled to match the dark UI).
  const state = busy
    ? { cls: 'is-saving', tip: 'Saving…', icon: <SpinnerIcon /> }
    : error
      ? { cls: 'is-error', tip: error, icon: <span className="embed-editor_save-mark">!</span> }
      : pending
        ? { cls: 'is-unsaved', tip: pending, icon: <UnsavedIcon /> }
        : { cls: 'is-saved', tip: 'All changes saved', icon: <CheckIcon /> }
  const node = (
    <Tooltip content={state.tip} side="bottom" delay={TOOLTIP_INSTANT_DELAY}>
      <span className={`embed-editor_save ${state.cls}`} tabIndex={0} aria-label={state.tip}>
        {state.icon}
      </span>
    </Tooltip>
  )
  return createPortal(node, target)
}
