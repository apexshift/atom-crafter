import type { NodeKind } from '../../shared/nodeKinds.ts';

export type PropValue =
  | { type: 'string'; value: string }
  | { type: 'expr'; value: string }
  | { type: 'bare' }
  | { type: 'spread'; value: string };

export interface AstroNode {
  id: string;
  kind: NodeKind;
  name?: string | undefined;
  props?: Record<string, PropValue> | undefined;
  children?: AstroNode[] | null | undefined;
  value?: string | undefined;
  source?: string | undefined;
  attrSource?: string | undefined;
  closeSource?: string | undefined;
  tightClose?: boolean | undefined;
  blankBefore?: number | undefined;
  blankAfter?: number | undefined;
  inner?: string | undefined;
  head?: string | undefined;
  headSource?: string | undefined;
  body?: string[] | undefined;
  bare?: boolean | undefined;
  test?: string | undefined;
  op?: string | undefined;
  jsx?: boolean | undefined;
  start?: number | undefined;
  end?: number | undefined;
  chunkFile?: string | undefined;
  chunkAggregate?: boolean | undefined;
  dynamicTag?: boolean | undefined;
  astroAsset?: boolean | undefined;

  mdBlanksBefore?: number | undefined;
  mdEsm?: boolean | undefined;
  mdSource?: string | undefined;
  mdIndent?: string | undefined;
  mdFence?: string | undefined;
  mdInfo?: string | undefined;
  mdUnclosed?: boolean | undefined;
  mdRaw?: string | undefined;
  mdGap?: string | undefined;
  mdTrail?: string | undefined;
  mdSetext?: string | undefined;
  mdImage?: boolean | undefined;
  mdMarker?: string | undefined;
  mdLoose?: boolean | undefined;
  mdNumbers?: number[] | undefined;
}

export type ParseTemplateResult = {
  nodes: AstroNode[];
  clean: boolean;
  trailingBlank?: number;
};

export type BailInfo = { what: string; near: string };
