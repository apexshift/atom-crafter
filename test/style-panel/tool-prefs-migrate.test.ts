// Prefs expand → migrate → contract: moden.* → atomcrafter.* (#799).

import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  loadLastTool,
  loadStyleSource,
  loadToolOrder,
  saveLastTool,
  saveStyleSource,
  saveToolOrder,
} from '../../electron-renderer/features/style-panel/shared/tool-prefs'
import { clearSession, loadSession, saveSession } from '../../electron-renderer/features/style-panel/shared/storage'
import type { AuthSession } from '../../electron-renderer/features/style-panel/shared/auth-client'

const store = new Map<string, string>()

afterEach(() => {
  store.clear()
  vi.unstubAllGlobals()
})

function stubStorage() {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v) },
    removeItem: (k: string) => { store.delete(k) },
  })
}

describe('tool-prefs moden → atomcrafter migrate (#799)', () => {
  test('reads legacy moden keys once, then rewrites atomcrafter and drops legacy', () => {
    stubStorage()
    store.set('moden.toolOrder', JSON.stringify(['a', 'b']))
    store.set('moden.lastTool', 'styles')
    store.set('moden.embedEditor.source', 'css:global')

    expect(loadToolOrder()).toEqual(['a', 'b'])
    expect(loadLastTool()).toBe('styles')
    expect(loadStyleSource()).toBe('css:global')

    expect(store.has('atomcrafter.toolOrder')).toBe(true)
    expect(store.has('atomcrafter.lastTool')).toBe(true)
    expect(store.has('atomcrafter.styleEditor.source')).toBe(true)
    expect(store.has('moden.toolOrder')).toBe(false)
    expect(store.has('moden.lastTool')).toBe(false)
    expect(store.has('moden.embedEditor.source')).toBe(false)
  })

  test('writes only atomcrafter keys', () => {
    stubStorage()
    saveToolOrder(['x'])
    saveLastTool('canvas')
    saveStyleSource('file:app.css')
    expect([...store.keys()].every((k) => k.startsWith('atomcrafter.'))).toBe(true)
    expect(loadToolOrder()).toEqual(['x'])
    expect(loadLastTool()).toBe('canvas')
    expect(loadStyleSource()).toBe('file:app.css')
  })
})

describe('session storage moden → atomcrafter migrate (#799)', () => {
  test('migrates moden.session on load and clears the legacy key', () => {
    stubStorage()
    const session: AuthSession = {
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: Date.now() + 60_000,
      user: { id: 'u1', email: 'a@b.c' },
      subscription: { status: 'subscribed', isLegacy: false, renewalDate: null },
    }
    store.set('moden.session', JSON.stringify(session))
    expect(loadSession()?.accessToken).toBe('a')
    expect(store.has('atomcrafter.session')).toBe(true)
    expect(store.has('moden.session')).toBe(false)

    saveSession(session)
    expect(store.has('atomcrafter.session')).toBe(true)
    expect([...store.keys()].filter((k) => k.includes('session'))).toEqual(['atomcrafter.session'])
    clearSession()
    expect(store.has('atomcrafter.session')).toBe(false)
  })
})
