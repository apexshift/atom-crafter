// Sync template codec bridge for the code dock HTML pane (#103).
// Reaches Electron only through ipc.template.* (bridge test gate).

import type { Node } from '../../../../engine/page/pageModel';
import { ipc } from '../../../platform/ipc';

type TemplateCodec = {
  serializeNodes: (nodes: Node[]) => string;
  parseTemplate: (source: string) => { nodes: Node[]; clean: boolean };
};

let cached: TemplateCodec | null = null;

/** Live codec from the Electron bridge, or null when `window` is unavailable. */
export function getTemplateCodec(): TemplateCodec | null {
  if (cached) return cached;
  if (typeof window === 'undefined') return null;
  cached = {
    serializeNodes: (nodes) => ipc.template.serializeNodes(nodes),
    parseTemplate: (source) => {
      const parsed = ipc.template.parseTemplate(source);
      // eslint-disable-next-line local/no-unvalidated-assertion
      return { nodes: parsed.nodes as Node[], clean: parsed.clean };
    },
  };
  return cached;
}

/** Test helper — drop the memo so a new bridge binding is picked up. */
export function resetTemplateCodecCache() {
  cached = null;
}
