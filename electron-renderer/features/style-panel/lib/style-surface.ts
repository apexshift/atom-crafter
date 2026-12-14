// consumer: Style inspector empty state, when the open page has no stylesheet and no style block
import { childrenOf, nameOf, type Node } from '../../../../engine/page/node.ts'
import { frontmatterText } from '../../../../engine/astro/print.ts'
import type { PageModel } from '../../../../shared/domain/pageModel.ts'

const CSS_IMPORT_RE = /^\s*import\s+(?:[\s\S]*?\sfrom\s+)?['"][^'"]+\.css['"]/m

export function pageHasStyleSurface(model: PageModel | null | undefined): boolean {
  if (!model) return false
  return CSS_IMPORT_RE.test(frontmatterText(model)) || hasStyleBlock(model.nodes)
}

function hasStyleBlock(nodes: Node[]): boolean {
  for (const node of nodes) {
    if (node.kind === 'raw' && nameOf(node) === 'style') return true
    const kids = childrenOf(node)
    if (kids && hasStyleBlock(kids)) return true
  }
  return false
}

export function stylesheetRel(existingRels: readonly string[]): string {
  const used = new Set(existingRels)
  if (!used.has('src/styles/styles.css')) return 'src/styles/styles.css'
  let n = 2
  while (used.has(`src/styles/styles-${n}.css`)) n += 1
  return `src/styles/styles-${n}.css`
}

export function styleBlockTarget(nodes: Node[]): { parentId: string | null; index: number } {
  const head = findElement(nodes, 'head')
  if (head) return { parentId: head.id, index: 0 }
  const root = nodes.find((node) => node.kind === 'element')
  if (root) return { parentId: root.id, index: 0 }
  return { parentId: null, index: 0 }
}

function findElement(nodes: Node[], tag: string): Node | null {
  for (const node of nodes) {
    if (node.kind === 'element' && nameOf(node) === tag) return node
    const kids = childrenOf(node)
    const found = kids ? findElement(kids, tag) : null
    if (found) return found
  }
  return null
}
