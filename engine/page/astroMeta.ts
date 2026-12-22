// consumer: Astro-specific metadata helpers — island badges and slot dividers in the Structure
// Astro-specific metadata helpers for Structure visualisation.
//
// Pure functions — no React, no store imports. Read from the Node model only.

import type { Node, PropValue } from './pageModel.ts';
import { propsOf } from './node.ts';

// The five Astro client directives that mark a component as an island.
const CLIENT_DIRECTIVES = ['load', 'idle', 'visible', 'media', 'only'] as const;
export type ClientDirective = (typeof CLIENT_DIRECTIVES)[number];

/**
 * Returns the client:* directive short name (e.g. "load", "idle") when the
 * node has one, or null for a static or non-component node.
 */
export function clientDirectiveOf(node: Node): ClientDirective | null {
  const props = propsOf(node);
  if (!props) return null;
  for (const directive of CLIENT_DIRECTIVES) {
    if (Object.prototype.hasOwnProperty.call(props, `client:${directive}`)) {
      return directive;
    }
  }
  return null;
}

export interface SlotGroup {
  /** null = default slot */
  slot: string | null;
  nodes: Node[];
}

export function childSlotKey(node: Node): string {
  const slotProp: PropValue | undefined = propsOf(node)?.['slot'];
  if (slotProp && slotProp.type === 'string' && typeof slotProp.value === 'string' && slotProp.value) {
    return slotProp.value;
  }
  return 'default';
}

/**
 * Groups an ordered list of child nodes by their `slot` prop value.
 *
 * - Nodes with a string-literal `slot` prop go into that named group.
 * - Nodes with no `slot` prop (or a non-string-literal prop) go into the
 *   default group (slot: null).
 * - Groups are returned in first-seen order: default first if any default
 *   children appear before the first named slot child, otherwise the order
 *   they are encountered in source.
 * - If all children are in the default slot, returns a single group with
 *   slot: null.
 */
export function slotGroupsOf(children: Node[]): SlotGroup[] {
  const order: Array<string | null> = [];
  const map = new Map<string | null, Node[]>();

  for (const child of children) {
    const slotProp: PropValue | undefined = propsOf(child)?.['slot'];
    const slotName: string | null =
      slotProp && slotProp.type === 'string' && typeof slotProp.value === 'string'
        ? slotProp.value
        : null;

    if (!map.has(slotName)) {
      order.push(slotName);
      map.set(slotName, []);
    }
    map.get(slotName)!.push(child);
  }

  return order.map((slot) => ({ slot, nodes: map.get(slot)! }));
}

/**
 * Returns true when slotGroupsOf would produce more than one group OR a
 * single named group — i.e. there is something worth showing a divider for.
 */
export function hasNamedSlotChildren(children: Node[]): boolean {
  for (const child of children) {
    const slotProp: PropValue | undefined = propsOf(child)?.['slot'];
    if (slotProp && slotProp.type === 'string' && typeof slotProp.value === 'string') {
      return true;
    }
  }
  return false;
}
