// consumer: style-panel host reader seam; type-only module with no visual catalogue entry.
//
// The seam between style-panel lib code and wherever host state lives.
//
// Plain lib functions (embed-sources) take a reader as an argument and never
// import the store. Lib React hooks (computed-style, computed-color, gap-hover)
// take it from HostReaderContext, whose default is the style-store adapter in
// ../styleStoreReader.ts — the one module that binds this seam to the store.
// Tests pass a fake holding plain state, as an argument or through the
// context provider. Host data and host callbacks both come through
// getState(); subscribe() says "something changed — read again".

import type { HostCallbacks, HostData } from '../useStyleStore'

export type HostSnapshot = HostData & HostCallbacks

export type HostReader = {
  getState: () => HostSnapshot
  /** Returns an unsubscribe. */
  subscribe: (listener: () => void) => () => void
}
