// Reading a page tree in a test: assert the kind, get the narrowed variant.
// A wrong kind fails the test with what was there instead.
import { isKind, type Node, type NodeKind } from '../../electron-renderer/page/node';

export function kindOf<K extends NodeKind>(n: Node | null | undefined, kind: K): Extract<Node, { kind: K }> {
  if (n && isKind(n, kind)) return n;
  throw new Error(`expected a ${kind} node, got ${n ? n.kind : String(n)}`);
}
