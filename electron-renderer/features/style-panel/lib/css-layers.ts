import postcss, { type AtRule, type ChildNode, type Root } from 'postcss'
import { CSS_LAYERS } from '../../../../shared/cssLayers'

const SHARED_LAYER: (typeof CSS_LAYERS)[number] = 'ac.shared'
const squash = (text: string) => text.replace(/\s+/g, '')
const ORDER_PARAMS = squash(CSS_LAYERS.join(','))

const isLayerAt = (node: ChildNode | undefined): node is AtRule =>
  node?.type === 'atrule' && node.name.toLowerCase() === 'layer'

function orderLine(root: Root): AtRule | null {
  const first = root.nodes.find((node) => node.type !== 'comment')
  return isLayerAt(first) && !first.nodes && squash(first.params) === ORDER_PARAMS ? first : null
}

function sharedBlock(root: Root): AtRule | null {
  return root.nodes.find((node): node is AtRule => isLayerAt(node) && !!node.nodes && squash(node.params) === SHARED_LAYER) ?? null
}

export function isLayered(root: Root): boolean {
  return orderLine(root) !== null
}

export function readContainer(root: Root): Root | AtRule | null {
  return isLayered(root) ? sharedBlock(root) : root
}

export function writeContainer(root: Root): Root | AtRule {
  const line = orderLine(root)
  if (!line) return root
  const existing = sharedBlock(root)
  if (existing) return existing
  const block = postcss.atRule({ name: 'layer', params: SHARED_LAYER, nodes: [] })
  line.after(block)
  return block
}

export function inWriteScope(node: ChildNode): boolean {
  let found = false
  readContainer(node.root())?.walk((child) => {
    if (child !== node) return
    found = true
    return false
  })
  return found
}
