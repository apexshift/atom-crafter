// Whether a node puts an element of its OWN on the page.
//
// `<Fragment>` and `<slot>` do not. They render what is inside them and nothing
// else, so no element on the page is theirs: nothing carries their name,
// nothing has their classes, nothing measures as them.
//
// The page can only answer about elements, and it answers by path — so asked
// what `<Fragment slot="column2">` rendered with, the canvas finds the element
// between its markers and hands back what it found. That element is the root
// `<div class="feature-image_wrap">` of the component the Fragment holds, and
// it answers to the Fragment's path on purpose: it is how a click inside the
// slot finds its way back to the node that put it there.
//
// So the canvas cannot tell them apart, and it should not have to. The model
// knows: a Fragment is a Fragment. Without that, the structure labelled the
// Fragment's row `feature-image_wrap` and drew the component beneath it — a
// component's own root shown as a page element wrapping the component.

import type { Node } from '../../../../engine/page/pageModel.js';
import { isParent, nameOf } from '../../../../engine/page/node.js';

export function rendersOwnElement(node: Node | null | undefined): boolean {
  if (!node) return false;
  const name = nameOf(node);
  return name !== 'Fragment' && name !== 'slot';
}

/**
 * What each node rendered with, keyed by node id — the map the structure labels
 * its rows from, and the breadcrumb and the canvas chip after it.
 *
 * `classesByPath` is what the page reported; `prefix` is the open component's
 * namespace, or '' for a page.
 */
export function liveClassesById(
  classesByPath: Record<string, string[] | undefined> | null | undefined,
  nodes: Node[] | null | undefined,
  prefix = '',
): Map<string, string[]> {
  const byId = new Map<string, string[]>();
  const walk = (list: Node[] | null | undefined, trail: number[]) => {
    (list || []).forEach((node, i) => {
      const t = [...trail, i];
      const hit = classesByPath?.[prefix + t.join('.')];
      // Only for a node that put an element of its own there: what the page
      // reports for a Fragment is whatever the Fragment holds.
      if (hit && hit.length && rendersOwnElement(node)) byId.set(node.id, hit);
      if (isParent(node) && Array.isArray(node.children)) walk(node.children, t);
    });
  };
  walk(nodes, []);
  return byId;
}

export function liveTagsById(
  tagsByPath: Record<string, string | undefined> | null | undefined,
  nodes: Node[] | null | undefined,
  prefix = '',
): Map<string, string> {
  const byId = new Map<string, string>();
  const walk = (list: Node[] | null | undefined, trail: number[]) => {
    (list || []).forEach((node, i) => {
      const t = [...trail, i];
      const hit = tagsByPath?.[prefix + t.join('.')];
      if (hit && rendersOwnElement(node)) byId.set(node.id, hit);
      if (isParent(node) && Array.isArray(node.children)) walk(node.children, t);
    });
  };
  walk(nodes, []);
  return byId;
}

export default rendersOwnElement;
