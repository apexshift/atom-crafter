// consumer: convert-to-component page use-case — selects the node then opens create-component (#701)
import { canConvertNode, type PageNodeContext } from './eligibility.ts';

export type ConvertToComponentDeps = {
  setSelectedId: (id: string) => void;
  requestConvert: () => void;
};

export function convertToComponent(deps: ConvertToComponentDeps, ctx: PageNodeContext): void {
  if (!canConvertNode(ctx)) return;
  deps.setSelectedId(ctx.nodeId);
  deps.requestConvert();
}
