// Typed page-model fixtures. A change to PageModel's required fields fails to
// compile here, once, instead of at every test that casts a literal.
import type { Node, PageModel } from '../../electron-renderer/page/pageModel';

/** `nodes` always wins; `extra` fills the optional fields (and imports). */
export function page(nodes: Node[] = [], extra: Partial<Omit<PageModel, 'nodes'>> = {}): PageModel {
  return { imports: [], ...extra, nodes };
}
