/*
 * Local UI preferences — kept separate from `storage.ts` (which owns the auth
 * session). Independent prefs:
 *   - toolOrder:   the user's drag-reordered order of tool ids
 *   - lastTool:    the tool that was open when the app last closed (view state)
 *   - styleSource: the style region the Style Editor last targeted for new styles
 * All best-effort: any read/parse failure falls back to a sensible default rather
 * than throwing, so a corrupt value never blocks the app from loading.
 *
 * Prefs keys migrated moden.* → atomcrafter.* (#799): expand reads legacy once,
 * rewrites the new key, then contracts by dropping the legacy key.
 */

const ORDER_KEY = 'atomcrafter.toolOrder'
const ORDER_KEY_LEGACY = 'moden.toolOrder'
const LAST_TOOL_KEY = 'atomcrafter.lastTool'
const LAST_TOOL_KEY_LEGACY = 'moden.lastTool'
// The style region the Style Editor last targeted for new custom styles —
// restored as the default so a chosen source (e.g. a global stylesheet) sticks
// across reloads.
const STYLE_SOURCE_KEY = 'atomcrafter.styleEditor.source'
const STYLE_SOURCE_KEY_LEGACY = 'moden.embedEditor.source'

function migrateKey(nextKey: string, legacyKey: string): string | null {
  try {
    const next = localStorage.getItem(nextKey)
    if (next != null) return next
    const legacy = localStorage.getItem(legacyKey)
    if (legacy == null) return null
    localStorage.setItem(nextKey, legacy)
    localStorage.removeItem(legacyKey)
    return legacy
  } catch {
    return null
  }
}

export function loadToolOrder(): string[] {
  try {
    const raw = migrateKey(ORDER_KEY, ORDER_KEY_LEGACY)
    if (!raw) return []
    // eslint-disable-next-line local/no-unvalidated-assertion
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((id): id is string => typeof id === 'string')
  } catch {
    return []
  }
}

export function saveToolOrder(ids: string[]) {
  try {
    localStorage.setItem(ORDER_KEY, JSON.stringify(ids))
    localStorage.removeItem(ORDER_KEY_LEGACY)
  } catch {
    /* noop */
  }
}

export function loadLastTool(): string | null {
  try {
    const raw = migrateKey(LAST_TOOL_KEY, LAST_TOOL_KEY_LEGACY)
    return raw && raw.length > 0 ? raw : null
  } catch {
    return null
  }
}

export function saveLastTool(id: string | null) {
  try {
    if (id) {
      localStorage.setItem(LAST_TOOL_KEY, id)
      localStorage.removeItem(LAST_TOOL_KEY_LEGACY)
    } else {
      localStorage.removeItem(LAST_TOOL_KEY)
      localStorage.removeItem(LAST_TOOL_KEY_LEGACY)
    }
  } catch {
    /* noop */
  }
}

export function loadStyleSource(): string | null {
  try {
    const raw = migrateKey(STYLE_SOURCE_KEY, STYLE_SOURCE_KEY_LEGACY)
    return raw && raw.length > 0 ? raw : null
  } catch {
    return null
  }
}

export function saveStyleSource(key: string | null) {
  try {
    if (key) {
      localStorage.setItem(STYLE_SOURCE_KEY, key)
      localStorage.removeItem(STYLE_SOURCE_KEY_LEGACY)
    } else {
      localStorage.removeItem(STYLE_SOURCE_KEY)
      localStorage.removeItem(STYLE_SOURCE_KEY_LEGACY)
    }
  } catch {
    /* noop */
  }
}

/**
 * Apply a saved id order to the current registry: known ids keep the saved
 * order, ids that no longer exist are dropped, and any tools missing from the
 * saved order (newly added) are appended in their registry order. This keeps a
 * stale localStorage value from ever hiding a tool.
 */
export function orderTools<T extends { id: string }>(tools: T[], savedOrder: string[]): T[] {
  const remaining = new Map(tools.map((tool) => [tool.id, tool]))
  const result: T[] = []
  for (const id of savedOrder) {
    const tool = remaining.get(id)
    if (tool) {
      result.push(tool)
      remaining.delete(id)
    }
  }
  for (const tool of tools) {
    if (remaining.has(tool.id)) result.push(tool)
  }
  return result
}
