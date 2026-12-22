import { brokenClassNotice, moveBrokenElementRules } from '../../../../engine/css/moveBrokenElementClass.ts'
import { isElementStylesheetPath } from '../../../../shared/cascadeLayers.ts'
import { useWorkspaceStore } from '../../../client/workspace/useWorkspaceStore.ts'
import { delay } from '../../../framework/schedule.ts'
import { styleRepo } from '../../../platform/styleRepo.ts'
import type { HostReader } from './host-reader.ts'

export type StyleCompanion = { path: string; before: string; after: string }

export type BrokenSettle = {
  notice: string
  primaryCss: string | null
  companions: StyleCompanion[]
}

type SyncDoc = (css: string, digest: string | undefined) => void

const openByPath = new Map<string, SyncDoc>()
let clearNotice: (() => void) | null = null

export function rememberStyleDoc(path: string, sync: SyncDoc): void {
  openByPath.set(path, sync)
}

export function showBrokenClassNotice(notice: string): void {
  clearNotice?.()
  useWorkspaceStore.getState().setToast({ msg: notice, kind: 'info' })
  clearNotice = delay(() => {
    clearNotice = null
    useWorkspaceStore.getState().setToast(null)
  }, 5000)
}

export function companionRestore(sheet: StyleCompanion, direction: 'undo' | 'redo'): () => Promise<void> {
  return async () => {
    const expected = direction === 'undo' ? sheet.after : sheet.before
    const next = direction === 'undo' ? sheet.before : sheet.after
    await replaceStyleText(sheet.path, expected, next)
  }
}

export async function replaceStyleText(path: string, expected: string, next: string): Promise<boolean> {
  if (expected === next) return true
  const read = await styleRepo.readFile(path)
  if (!read.ok || read.value.css !== expected) return false
  const wrote = await styleRepo.writeFile({ filePath: path, css: next, baseDigest: read.value.digest ?? null })
  if (!wrote.ok || !wrote.value.ok) return false
  const sync = openByPath.get(path)
  if (sync) sync(next, wrote.value.digest)
  return true
}

export async function writeCompanionSheets(
  sheets: readonly StyleCompanion[],
  direction: 'forward' | 'back',
): Promise<boolean> {
  const done: StyleCompanion[] = []
  for (const sheet of sheets) {
    const expected = direction === 'forward' ? sheet.before : sheet.after
    const next = direction === 'forward' ? sheet.after : sheet.before
    if (await replaceStyleText(sheet.path, expected, next)) {
      done.push(sheet)
      continue
    }
    for (const written of done) {
      const undoExpected = direction === 'forward' ? written.after : written.before
      const undoNext = direction === 'forward' ? written.before : written.after
      await replaceStyleText(written.path, undoExpected, undoNext)
    }
    return false
  }
  return true
}

export function companionSheetOps(sheets: readonly StyleCompanion[]): {
  undo: () => Promise<void>
  redo: () => Promise<void>
} {
  const undoOrder = [...sheets].sort((a, b) => Number(isElementStylesheetPath(b.path)) - Number(isElementStylesheetPath(a.path)))
  const redoOrder = [...sheets].sort((a, b) => Number(isElementStylesheetPath(a.path)) - Number(isElementStylesheetPath(b.path)))
  return {
    undo: async () => {
      for (const sheet of undoOrder) await replaceStyleText(sheet.path, sheet.after, sheet.before)
    },
    redo: async () => {
      for (const sheet of redoOrder) await replaceStyleText(sheet.path, sheet.before, sheet.after)
    },
  }
}

type SettleOrigin =
  | { kind: 'file'; path: string }
  | { kind: 'astro'; path: string }
  | { kind: 'node'; nodeId: string }

export async function planBrokenSettle(
  reader: HostReader,
  origin: SettleOrigin,
  primaryText: string,
): Promise<BrokenSettle | null> {
  const writingElement = origin.kind === 'file' && isElementStylesheetPath(origin.path)
  const writingSurface = origin.kind === 'file' && !writingElement
  let listed: Awaited<ReturnType<typeof styleRepo.listFiles>>
  try {
    listed = await styleRepo.listFiles(reader.getState().projectPath ?? undefined)
  } catch {
    return null
  }
  if (!listed.ok) return null
  const paths = listed.value.files.map((file) => file.path).sort((a, b) => a.localeCompare(b))
  const elementPath = paths.find((path) => isElementStylesheetPath(path)) ?? null
  const surfacePath = writingSurface ? origin.path : (paths.find((path) => !isElementStylesheetPath(path)) ?? null)
  if (!elementPath || !surfacePath || elementPath === surfacePath) return null
  const elementCss = writingElement ? primaryText : await readCss(elementPath)
  const surfaceCss = writingSurface ? primaryText : await readCss(surfacePath)
  if (elementCss === null || surfaceCss === null) return null
  const moved = moveBrokenElementRules(elementCss, surfaceCss)
  if (moved.moved.length === 0) return null
  const notice = brokenClassNotice(moved.moved)
  if (!notice) return null
  const companions: StyleCompanion[] = []
  if (!writingSurface) companions.push({ path: surfacePath, before: surfaceCss, after: moved.surfaceCss })
  if (!writingElement) companions.push({ path: elementPath, before: elementCss, after: moved.elementCss })
  const primaryCss = writingElement ? moved.elementCss : writingSurface ? moved.surfaceCss : null
  return { notice, primaryCss, companions }
}

async function readCss(path: string): Promise<string | null> {
  const read = await styleRepo.readFile(path)
  if (!read.ok) return null
  return read.value.css
}
