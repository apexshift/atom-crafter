// VariableConnect cache keyed by projectPath (#798).

import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  ensureSharedProjectVars,
  peekSharedVars,
  resetSharedVarsCache,
  subscribeSharedVars,
} from '../../electron-renderer/features/style-panel/lib/shared-project-vars'
import type { ProjectVariable } from '../../electron-renderer/features/style-panel/lib/embed-sources'
import { fakeHostReader } from '../helpers/fakeHostReader'

afterEach(() => {
  resetSharedVarsCache()
})

function fakeVar(name: string, projectTag: string): ProjectVariable {
  return {
    collection: projectTag,
    group: ':root',
    name,
    value: '1rem',
    binding: `var(--${name})`,
    type: 'Size',
  }
}

describe('ensureSharedProjectVars — project-scoped cache (#798)', () => {
  test('loads variables for the open projectPath', async () => {
    const reader = fakeHostReader({ projectPath: '/proj/a' })
    const stream = vi.fn(async (_r, onAdd: (v: ProjectVariable) => void) => {
      onAdd(fakeVar('space-a', 'A'))
      return [fakeVar('space-a', 'A')]
    })
    ensureSharedProjectVars(reader, stream as never)
    await vi.waitFor(() => expect(peekSharedVars().done).toBe(true))
    expect(peekSharedVars().projectPath).toBe('/proj/a')
    expect(peekSharedVars().vars.map((v) => v.name)).toEqual(['space-a'])
  })

  test('switching projectPath clears prior chips before the new stream settles', async () => {
    const reader = fakeHostReader({ projectPath: '/proj/a' })
    let resolveA!: () => void
    const streamA = vi.fn(async (_r, onAdd: (v: ProjectVariable) => void, isCancelled: () => boolean) => {
      onAdd(fakeVar('from-a', 'A'))
      await new Promise<void>((r) => { resolveA = r })
      if (isCancelled()) return []
      return [fakeVar('from-a', 'A')]
    })
    ensureSharedProjectVars(reader, streamA as never)
    await vi.waitFor(() => expect(peekSharedVars().vars).toHaveLength(1))
    expect(peekSharedVars().vars[0].name).toBe('from-a')

    reader.set({ projectPath: '/proj/b' })
    const streamB = vi.fn(async (_r, onAdd: (v: ProjectVariable) => void) => {
      onAdd(fakeVar('from-b', 'B'))
      return [fakeVar('from-b', 'B')]
    })
    ensureSharedProjectVars(reader, streamB as never)
    // Immediately after the switch, A's entries must not remain.
    expect(peekSharedVars().projectPath).toBe('/proj/b')
    expect(peekSharedVars().vars.map((v) => v.name)).not.toContain('from-a')

    resolveA()
    await vi.waitFor(() => expect(peekSharedVars().done).toBe(true))
    expect(peekSharedVars().vars.map((v) => v.name)).toEqual(['from-b'])
    expect(peekSharedVars().vars.map((v) => v.collection)).not.toContain('A')
  })

  test('subscribers are notified on project invalidation', () => {
    const reader = fakeHostReader({ projectPath: '/proj/a' })
    const seen: Array<string | null> = []
    const unsub = subscribeSharedVars(() => seen.push(peekSharedVars().projectPath))
    ensureSharedProjectVars(reader, (async () => []) as never)
    reader.set({ projectPath: '/proj/b' })
    ensureSharedProjectVars(reader, (async () => []) as never)
    unsub()
    expect(seen).toContain('/proj/b')
  })
})
