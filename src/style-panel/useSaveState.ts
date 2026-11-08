// consumer: style-panel save state — EmbedEditor's busy flag, status line, save
// error, native-fallback notice and the page-embed edits held while a component is
// open. Every write path reports through it.
import { useCallback, useEffect, useRef, useState } from 'react'

export function useSaveState() {
  const [status, setStatus] = useState('Select an element to inspect its embed styles.')
  const [busy, setBusy] = useState(false)
  // Last save failure (surfaced by the header save indicator, not as body text).
  const [saveError, setSaveError] = useState<string | null>(null)
  // When a native (Webflow class) write can't apply and we fall back to an embed,
  // the reason — surfaced inline so the fallback isn't silent.
  const [nativeFallback, setNativeFallback] = useState<string | null>(null)
  const pendingKeysRef = useRef<Set<string>>(new Set())
  // Keys of page-level embeds with edits that couldn't be written while a
  // component is open. Mirrored into pendingKeysRef for use inside callbacks.
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(new Set())
  const busyRef = useRef(false)
  // Defer the VISIBLE busy state (which disables controls + spins the save indicator)
  // so a quick save — the common case — never flashes the panel disabled. The poll
  // gate (busyRef) still flips immediately; only the on-screen disable waits out this
  // delay, so a genuinely slow/stuck write still locks the controls to stop edits
  // piling up. Most single writes finish well under this, so they never disable.
  const busyTimerRef = useRef<number | null>(null)
  const setBusyBoth = useCallback((value: boolean) => {
    busyRef.current = value // gate the external-sync poll immediately (before any await)
    if (value) {
      setSaveError(null) // a new save starts → clear the last error
      if (busyTimerRef.current == null) {
        busyTimerRef.current = window.setTimeout(() => { busyTimerRef.current = null; setBusy(true) }, 300)
      }
    } else {
      if (busyTimerRef.current != null) { window.clearTimeout(busyTimerRef.current); busyTimerRef.current = null }
      setBusy(false)
    }
  }, [])
  useEffect(() => () => { if (busyTimerRef.current != null) window.clearTimeout(busyTimerRef.current) }, [])
  const markPending = useCallback((key: string) => {
    if (pendingKeysRef.current.has(key)) return
    const next = new Set(pendingKeysRef.current).add(key)
    pendingKeysRef.current = next
    setPendingKeys(next)
  }, [])
  const clearPending = useCallback((key: string) => {
    if (!pendingKeysRef.current.has(key)) return
    const next = new Set(pendingKeysRef.current)
    next.delete(key)
    pendingKeysRef.current = next
    setPendingKeys(next)
  }, [])
  return {
    setStatus, busy, busyRef, setBusyBoth, saveError, setSaveError, nativeFallback, setNativeFallback,
    pendingKeys, pendingKeysRef, setPendingKeys, markPending, clearPending,
  }
}

export type SaveState = ReturnType<typeof useSaveState>
