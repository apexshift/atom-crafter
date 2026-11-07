// consumer: style-panel host reader — the production HostReader over useStyleStore,
// and the React context that hands it to panel components and lib hooks.
//
// Lib code takes a HostReader instead of importing the store (see
// lib/host-reader.ts). This file is the one place that binds the two.

import { createContext, useContext } from 'react'
import { useStyleStore } from './useStyleStore'
import type { HostReader } from './lib/host-reader'

/**
 * The style store as a HostReader.
 *
 * subscribe() notifies on a microtask, coalesced per listener: StylePanel writes
 * host data during its own render, and a listener that sets React state must
 * not run while another component is rendering. One render that patches many
 * fields still wakes each listener once.
 */
export const styleStoreReader: HostReader = {
  getState: () => useStyleStore.getState(),
  subscribe: (listener) => {
    let queued = false
    let live = true
    const off = useStyleStore.subscribe(() => {
      if (queued) return
      queued = true
      queueMicrotask(() => {
        queued = false
        if (live) listener()
      })
    })
    return () => {
      live = false
      off()
    }
  },
}

/** Defaults to the style store, so swatches outside the style panel (Variables)
 *  need no provider. Tests provide a fake reader. */
export const HostReaderContext = createContext<HostReader>(styleStoreReader)

export function useHostReader(): HostReader {
  return useContext(HostReaderContext)
}
