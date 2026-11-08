// Style-panel host types and page-model utilities.
//
// Host state itself lives in the style store (src/style-panel/useStyleStore.ts);
// panel and lib code read it through the host reader (lib/host-reader.ts).

export type HostNode = {
  id: string
  kind: string
  name?: string
  props?: Record<string, { type: string; value?: string } | null>
  children?: HostNode[] | null
  inner?: string
}

/** Which sides of which box the spacing control is pointing at, and what each
 *  one says — the label is the authored value ("4.8rem"), not the pixels. */
export type SpacingHover = {
  /** 'gap' lights the space BETWEEN children rather than around one element. */
  kind: 'padding' | 'margin' | 'gap'
  /** Edges for padding and margin; axes for gap. */
  sides: Array<'top' | 'right' | 'bottom' | 'left' | 'row' | 'column'>
  labels: Record<string, string>
}

export type UndoCommand = {
  label?: string
  /** Edits sharing a key inside one burst collapse into a single step. */
  coalesceKey?: string | null
  undo: () => void | Promise<void>
  redo: () => void | Promise<void>
}

// Depth-first walk of the page model.
export function walkNodes(
  nodes: HostNode[] | null | undefined,
  visit: (node: HostNode, parent: HostNode | null) => void,
  parent: HostNode | null = null,
) {
  for (const n of nodes || []) {
    visit(n, parent)
    if (Array.isArray(n.children)) walkNodes(n.children, visit, n)
  }
}

export function findNode(nodes: HostNode[] | null | undefined, id: string): HostNode | null {
  let found: HostNode | null = null
  walkNodes(nodes, (n) => {
    if (!found && n.id === id) found = n
  })
  return found
}

// A prop's literal string value, or '' for expressions and bare attributes —
// the panel matches selectors against text, and `class={x}` has no text.
export function propText(node: HostNode | null | undefined, name: string): string {
  const p = node?.props?.[name]
  if (!p || p.type !== 'string') return ''
  return String(p.value ?? '')
}
