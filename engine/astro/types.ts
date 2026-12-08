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

export interface PageImport {
  name: string;
  path: string;
  quote?: string | undefined;
  named?: boolean | undefined;
  imported?: string | undefined;
  typeOnly?: boolean | undefined;
  at?: number | undefined;
}

export interface PageModel {
  imports: PageImport[];
  frontmatterLead?: string | undefined;
  extraFrontmatter?: string | undefined;
  extraFrontmatterSpaced?: boolean | undefined;
  hadFrontmatter?: boolean | undefined;
  trailingBlank?: number | undefined;
  nodes: Node[];
  bodyStart?: number | undefined;
  format?: string | undefined;
  esm?: string | string[] | undefined;
  mdEol?: string | undefined;
  mdEndsWithNewline?: boolean | undefined;
  mdHasFrontmatter?: boolean | undefined;
  frontmatterLang?: string | undefined;
  layoutPath?: string | null | undefined;
}
