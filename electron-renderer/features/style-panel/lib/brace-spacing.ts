import type { AtRule, ChildNode, Root, Rule } from 'postcss'

const hasBody = (node: ChildNode): node is Rule | AtRule =>
  node.type === 'rule' || (node.type === 'atrule' && node.nodes !== undefined)

export function spaceNewBlocks(root: Root): void {
  let between = ' '
  root.walk((node) => {
    if (!hasBody(node) || node.raws.between === undefined) return
    between = node.raws.between
    return false
  })
  root.walk((node) => {
    if (hasBody(node) && node.raws.between === undefined) node.raws.between = between
  })
}
