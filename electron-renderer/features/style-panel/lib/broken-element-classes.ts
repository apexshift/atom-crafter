import postcss, { AtRule, Rule, type ChildNode, type Container, type Root } from 'postcss'
import { isElementClass, elementSheetPath } from '../../../../shared/elementClass.ts'
import { isLayered, writeContainer } from './css-layers'
import { spaceNewBlocks } from './brace-spacing'
import { dropEmptyModelBlock } from './style-model'
import { dropEmptyAtRules } from '../../../../engine/css/removeClassRules.ts'
import type { StyleDoc } from './embed-sources'

const LEADING_CLASS = /^\.([\w-]+)/

function brokenNames(rule: Rule): string[] | null {
  const names: string[] = []
  for (const selector of rule.selectors) {
    const name = LEADING_CLASS.exec(selector.trim())?.[1]
    if (!name || isElementClass(name)) return null
    names.push(name)
  }
  return names
}

function depth(node: ChildNode | Container): number {
  let levels = 0
  for (let parent = node.parent; parent && parent.type !== 'root'; parent = parent.parent) levels += 1
  return levels
}

function wrapperChain(rule: Rule): AtRule[] {
  const chain: AtRule[] = []
  for (let parent = rule.parent; parent instanceof AtRule; parent = parent.parent) chain.unshift(parent)
  return chain
}

function isTopLevel(rule: Rule): boolean {
  for (let parent = rule.parent; parent && parent.type !== 'root'; parent = parent.parent) {
    if (!(parent instanceof AtRule)) return false
  }
  return true
}

const normParams = (params: string) => params.replace(/\s+/g, '').toLowerCase()

const childDepth = (container: Container) => (container.type === 'root' ? 0 : depth(container) + 1)

function reindent(text: string, shift: number): string {
  return shift ? text.replace(/\n(?=[ \t]*(?:[^ \t\n]|$))/g, `\n${'  '.repeat(shift)}`) : text
}

function settle(node: Rule | AtRule, shift: number, level: number): void {
  if (node.raws.after !== undefined) node.raws.after = reindent(node.raws.after, shift)
  node.raws.before = node.raws.before?.includes('\n') ? reindent(node.raws.before, shift) : `\n${'  '.repeat(level)}`
}

function matchingAtRule(container: Container, like: AtRule): AtRule {
  const found = container.nodes?.find((node): node is AtRule =>
    node instanceof AtRule && node.name.toLowerCase() === like.name.toLowerCase() && normParams(node.params) === normParams(like.params))
  if (found) return found
  const created = postcss.atRule({ name: like.name, params: like.params, raws: { ...like.raws } })
  const level = childDepth(container)
  settle(created, level - depth(like), level)
  container.append(created)
  return created
}

function moveInto(container: Container, rule: Rule): void {
  const level = childDepth(container)
  const shift = level - depth(rule)
  rule.walk((node) => {
    if (node.raws.before !== undefined) node.raws.before = reindent(node.raws.before, shift)
    if ((node.type === 'rule' || node.type === 'atrule') && node.raws.after !== undefined) node.raws.after = reindent(node.raws.after, shift)
  })
  settle(rule, shift, level)
  container.append(rule)
}

export function brokenElementRules(sheet: Root): Rule[] {
  const broken: Rule[] = []
  sheet.walkRules((rule) => {
    if (isTopLevel(rule) && brokenNames(rule)) broken.push(rule)
  })
  return broken
}

export function moveBrokenElementRules(sheet: Root, target: Root): string[] {
  const broken = brokenElementRules(sheet)
  if (!broken.length) return []
  const names = new Set<string>()
  const top = writeContainer(target)
  for (const rule of broken) {
    for (const name of brokenNames(rule) ?? []) names.add(name)
    const from = rule.parent
    const into = wrapperChain(rule).reduce<Container>((container, wrapper) => matchingAtRule(container, wrapper), top)
    moveInto(into, rule)
    dropEmptyAtRules(from)
  }
  dropEmptyModelBlock(sheet)
  spaceNewBlocks(target)
  return [...names]
}

export function sharedStyleTarget(docs: Iterable<StyleDoc>, projectPath: string, preferredKey: string | null): StyleDoc | null {
  const sheetPath = elementSheetPath(projectPath)
  const candidates = [...docs].filter((doc) =>
    doc.source.origin.kind === 'file' && doc.source.origin.path !== sheetPath && doc.regions[0]?.root)
  const layered = candidates.filter((doc) => {
    const root = doc.regions[0]?.root
    return root ? isLayered(root) : false
  })
  const pool = layered.length ? layered : candidates
  return pool.find((doc) => doc.source.key === preferredKey) ?? pool[0] ?? null
}
