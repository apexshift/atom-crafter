// consumer: VariableConnect — project-scoped variable cache (#798).
//
// Chips and the picker list must never show another project's variables after a
// switch. State is namespaced by `projectPath`; a different path clears the
// in-flight list before streaming starts again.

import { streamProjectVariables, type ProjectVariable } from './embed-sources'
import type { HostReader } from './host-reader'

export type SharedVarsSnapshot = {
  projectPath: string | null
  vars: ProjectVariable[]
  done: boolean
  loading: boolean
}

function empty(projectPath: string | null = null): SharedVarsSnapshot {
  return { projectPath, vars: [], done: false, loading: false }
}

let state: SharedVarsSnapshot = empty()
const listeners = new Set<() => void>()

function notify(): void {
  listeners.forEach((fn) => fn())
}

/** Current cache snapshot (for hooks and tests). */
export function peekSharedVars(): SharedVarsSnapshot {
  return state
}

/** Subscribe to cache mutations (add / project switch / load complete). */
export function subscribeSharedVars(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** Test helper — wipe the module cache between cases. */
export function resetSharedVarsCache(): void {
  state = empty()
  notify()
}

/**
 * Ensure variables for the reader's current `projectPath` are loading or loaded.
 * Switching projects invalidates prior entries immediately.
 */
export function ensureSharedProjectVars(
  reader: HostReader,
  stream: typeof streamProjectVariables = streamProjectVariables,
): void {
  const projectPath = reader.getState().projectPath ?? null
  if (state.projectPath !== projectPath) {
    state = empty(projectPath)
    notify()
  }
  if (state.done || state.loading) return

  // Null projectPath still streams: production returns [] until a project is
  // open; tests mock the stream. Do not short-circuit to empty/`done` or the
  // picker stays blank under the default store reader.
  state = { ...state, loading: true }
  const pathAtStart = projectPath
  const seen = new Set<string>()
  void stream(
    reader,
    (v) => {
      if (state.projectPath !== pathAtStart) return
      if (seen.has(v.binding)) return
      seen.add(v.binding)
      state = { ...state, vars: [...state.vars, v] }
      notify()
    },
    () => state.projectPath !== pathAtStart,
  ).then(() => {
    if (state.projectPath !== pathAtStart) return
    state = { ...state, done: true, loading: false }
    notify()
  })
}
