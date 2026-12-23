import postcss from 'postcss'
import { styleRepo } from '../../../platform/styleRepo.ts'
import { syncStyleDoc } from '../../../platform/styleDocSync.ts'
import { ELEMENT_STYLESHEET_REL, isElementStylesheetPath } from '../../../../shared/cascadeLayers.ts'
import { trackStyleDoc, type StyleDoc, type StyleSource } from './embed-sources'
import type { HostReader } from './host-reader'

export function elementStylesheetPath(projectPath: string): string {
  return `${projectPath.replace(/[/\\]+$/, '')}/${ELEMENT_STYLESHEET_REL}`
}

export function isElementStyleDoc(doc: StyleDoc | undefined): boolean {
  return !!doc && doc.source.origin.kind === 'file' && isElementStylesheetPath(doc.source.origin.path)
}

export async function ensureElementStyleDoc(
  reader: HostReader,
  docByKey: Map<string, StyleDoc>,
): Promise<StyleDoc | null> {
  const projectPath = reader.getState().projectPath
  if (!projectPath) return null
  for (const doc of docByKey.values()) {
    if (!isElementStyleDoc(doc)) continue
    trackStyleDoc(doc)
    return doc
  }
  const filePath = elementStylesheetPath(projectPath)
  const read = await styleRepo.readFile(filePath)
  let css = ''
  let digest: string | undefined
  if (read.ok) {
    css = read.value?.css ?? ''
    if (typeof read.value?.digest === 'string') digest = read.value.digest
  } else {
    const wrote = await styleRepo.writeFile({ filePath, css: '', baseDigest: null })
    if (!wrote.ok || !wrote.value.ok) return null
    digest = wrote.value.digest
    syncStyleDoc(filePath, '', digest)
  }
  const source: StyleSource = {
    key: `file:${filePath}`,
    label: ELEMENT_STYLESHEET_REL,
    classNames: [],
    fromComponent: false,
    componentName: null,
    order: 0,
    element: filePath,
    origin: { kind: 'file', path: filePath },
  }
  let root
  try {
    root = postcss.parse(css)
  } catch {
    return null
  }
  const doc: StyleDoc = {
    source,
    code: css,
    segments: ['', ''],
    regions: [{ start: 0, end: css.length, css, root }],
  }
  if (digest !== undefined) doc.digest = digest
  trackStyleDoc(doc)
  docByKey.set(source.key, doc)
  return doc
}
