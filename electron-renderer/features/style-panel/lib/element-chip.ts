import { isElementClass, mintElementClass, type ElementClass } from '../../../../shared/elementClass.ts'
import { getsElementClass, type AcceptsClass } from '../../../../engine/page/elementClasses.ts'
import { findNode, propText, type HostNode } from './host'

export type ElementChip =
  | { kind: 'class'; className: ElementClass }
  | { kind: 'pending' }
  | { kind: 'classless-component'; componentName: string }
  | { kind: 'none' }

export function elementChipFor(
  node: { kind: string; name?: string | undefined } | null | undefined,
  classes: readonly string[],
  acceptsClass: AcceptsClass,
): ElementChip {
  if (!node) return { kind: 'none' }
  if (node.kind === 'component' && node.name !== undefined && !acceptsClass(node.name)) {
    return { kind: 'classless-component', componentName: node.name }
  }
  const className = classes.find(isElementClass)
  if (className) return { kind: 'class', className }
  return getsElementClass(node, acceptsClass) ? { kind: 'pending' } : { kind: 'none' }
}

export function hasElementChip(chip: ElementChip): chip is Extract<ElementChip, { kind: 'class' | 'pending' }> {
  return chip.kind === 'class' || chip.kind === 'pending'
}

export type ElementTarget = { nodeId: string; className: ElementClass; minted: boolean }

function classWords(node: HostNode | null): string[] {
  return propText(node, 'class').split(/\s+/).filter(Boolean)
}

export function elementTargets(
  nodes: HostNode[],
  selectedIds: readonly string[],
  anchor: { nodeId: string; className: ElementClass },
  taken: ReadonlySet<string>,
  acceptsClass: AcceptsClass,
): ElementTarget[] {
  const used = new Set([...taken, anchor.className])
  const targets: ElementTarget[] = [{ ...anchor, minted: !classWords(findNode(nodes, anchor.nodeId)).includes(anchor.className) }]
  for (const nodeId of selectedIds) {
    const node = nodeId === anchor.nodeId ? null : findNode(nodes, nodeId)
    if (!node) continue
    const own = classWords(node).find(isElementClass)
    if (own) {
      targets.push({ nodeId, className: own, minted: false })
    } else if (getsElementClass(node, acceptsClass)) {
      const className = mintElementClass(used)
      used.add(className)
      targets.push({ nodeId, className, minted: true })
    }
  }
  return targets
}

export function sharedClasses(nodes: HostNode[], selectedIds: readonly string[]): ReadonlySet<string> | null {
  if (selectedIds.length < 2) return null
  const [first, ...rest] = selectedIds.map((id) => classWords(findNode(nodes, id)).filter((name) => !isElementClass(name)))
  return new Set((first ?? []).filter((name) => rest.every((words) => words.includes(name))))
}
