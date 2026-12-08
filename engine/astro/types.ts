import type { Node } from '../../shared/domain/pageNode.ts';

export type WithoutId<N> = N extends Node ? Omit<N, 'id'> : never;
export type FreshNode = WithoutId<Node>;

export type BailInfo = { what: string; near: string };

export type ParseTemplateResult = {
  nodes: Node[];
  clean: boolean;
  trailingBlank?: number;
  bail?: BailInfo;
};

