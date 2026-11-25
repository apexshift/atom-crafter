// Pure rewrite of static page hrefs and import specifiers. No filesystem access.
// The page:rename handler reads files, calls this, and writes the results.

import { parse } from '@astrojs/compiler/sync';
import type { AttributeNode, Node, ParentNode } from '@astrojs/compiler/types';
import path from 'node:path';
import ts from 'typescript';
import { applySourceEdits, extractFrontmatter, type SourceEdit } from '../properties/propertySyntax.ts';

export interface PageLinkRewriteContext {
  /** Absolute path of the file being rewritten. */
  importerPath: string;
  /** Absolute path of the page before the rename. */
  oldPagePath: string;
  /** Absolute path of the page after the rename. */
  newPagePath: string;
  /**
   * Route strings that count as the old page. The route and its opposite
   * trailing-slash form, except `/`, which is only `/`. Empty for a dynamic
   * route (one that contains `[`).
   */
  oldRoutes: readonly string[];
  /** Route the page will serve after the rename. */
  newRoute: string;
}

function hasChildren(node: Node): node is ParentNode {
  // eslint-disable-next-line local/no-unvalidated-assertion -- compiler nodes are a union; an array `children` is the parent case
  return Array.isArray((node as ParentNode).children);
}

function walk(nodes: readonly Node[], visit: (node: Node) => void): void {
  for (const node of nodes) {
    visit(node);
    if (hasChildren(node)) walk(node.children, visit);
  }
}

function isNamedLink(node: Node): node is Node & { name: string; attributes: AttributeNode[] } {
  if (node.type !== 'element' && node.type !== 'component' && node.type !== 'custom-element') return false;
  if (!('name' in node) || (node.name !== 'a' && node.name !== 'Link')) return false;
  return Array.isArray(node.attributes);
}

function quotedValueSpan(source: string, attr: AttributeNode): { start: number; end: number } | null {
  if (attr.kind !== 'quoted' || attr.name !== 'href') return null;
  const nameStart = attr.position?.start.offset;
  if (nameStart === undefined || !attr.raw || attr.raw.length < 2) return null;
  const at = source.indexOf(attr.raw, nameStart + attr.name.length);
  if (at < 0) return null;
  return { start: at + 1, end: at + attr.raw.length - 1 };
}

function pointsAtPage(spec: string, importerPath: string, oldPagePath: string): boolean {
  if (!spec.startsWith('.')) return false;
  const resolved = path.resolve(path.dirname(importerPath), spec);
  const old = path.resolve(oldPagePath);
  if (resolved === old) return true;
  return resolved === old.replace(/\.(astro|mdx?)$/i, '');
}

function relativeSpecifier(fromFile: string, toFile: string, keepExtension: boolean): string {
  const target = keepExtension ? toFile : toFile.replace(/\.(astro|mdx?)$/i, '');
  let rel = path.relative(path.dirname(fromFile), target).split(path.sep).join('/');
  if (!rel.startsWith('.')) rel = `./${rel}`;
  return rel;
}

function hrefEdits(source: string, ctx: PageLinkRewriteContext, ast: Node): SourceEdit[] {
  if (ctx.oldRoutes.length === 0) return [];
  const routes = new Set(ctx.oldRoutes);
  const edits: SourceEdit[] = [];
  const children = hasChildren(ast) ? ast.children : [];
  walk(children, (node) => {
    if (!isNamedLink(node)) return;
    for (const attr of node.attributes) {
      if (attr.kind !== 'quoted' || typeof attr.value !== 'string' || !routes.has(attr.value)) continue;
      const span = quotedValueSpan(source, attr);
      if (!span) continue;
      if (source.slice(span.start, span.end) !== attr.value) continue;
      if (attr.value === ctx.newRoute) continue;
      edits.push({ start: span.start, end: span.end, replacement: ctx.newRoute });
    }
  });
  return edits;
}

function specifierEdits(source: string, ctx: PageLinkRewriteContext): SourceEdit[] {
  const fm = extractFrontmatter(source);
  if (!fm) return [];
  const sf = ts.createSourceFile(ctx.importerPath, fm.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: SourceEdit[] = [];
  const visit = (node: ts.Node): void => {
    const decl = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node : null;
    if (decl && !(ts.isImportDeclaration(decl) && !decl.importClause)) {
      const spec = decl.moduleSpecifier;
      if (spec && ts.isStringLiteral(spec) && pointsAtPage(spec.text, ctx.importerPath, ctx.oldPagePath)) {
        const keepExtension = /\.(astro|mdx?)$/i.test(spec.text);
        const rel = relativeSpecifier(ctx.importerPath, ctx.newPagePath, keepExtension);
        const start = fm.start + spec.getStart(sf) + 1;
        const end = fm.start + spec.getEnd() - 1;
        if (source.slice(start, end) === spec.text && spec.text !== rel) {
          edits.push({ start, end, replacement: rel });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return edits;
}

/** Rewrites static `a`/`Link` hrefs and relative `from` specifiers that point at the old page. */
export function rewritePageReferences(source: string, ctx: PageLinkRewriteContext): string {
  let ast: Node;
  try {
    const parsed = parse(source, { position: true });
    if (parsed.diagnostics.some((d) => d.severity === 1)) return source;
    ast = parsed.ast;
  } catch {
    return source;
  }
  const edits = [...hrefEdits(source, ctx, ast), ...specifierEdits(source, ctx)];
  if (edits.length === 0) return source;
  return applySourceEdits(source, edits);
}
