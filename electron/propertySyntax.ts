// Low-level TypeScript AST helpers for reading and editing component prop
// declarations. No filesystem access, no IPC — pure source manipulation.

import ts from 'typescript';

export interface SourceEdit {
  start: number;
  end: number;
  replacement: string;
}

/** Extracts the frontmatter block (between `---`) from an Astro source string. */
export function extractFrontmatter(source: string): { text: string; start: number; end: number } | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source);
  if (!match || match.index !== 0) return null;
  const start = 4; // '---\n'
  return { text: match[1], start, end: start + match[1].length };
}

/** Collects every AST node of the given `kind` from `file`. */
export function syntaxNodes<T extends ts.Node>(file: ts.SourceFile, kind: ts.SyntaxKind): T[] {
  const results: T[] = [];
  function visit(node: ts.Node) {
    if (node.kind === kind) results.push(node as T);
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(file, visit);
  return results;
}

/** Returns true when the variable declaration is `const { … } = Astro.props`. */
export function isAstroProps(decl: ts.VariableDeclaration): boolean {
  if (!decl.initializer) return false;
  const init = decl.initializer;
  if (!ts.isPropertyAccessExpression(init)) return false;
  return (
    ts.isIdentifier(init.expression) &&
    init.expression.text === 'Astro' &&
    init.name.text === 'props'
  );
}

/** Applies a single position-based replacement to `source`. */
export function applySourceEdit(source: string, edit: SourceEdit): string {
  return source.slice(0, edit.start) + edit.replacement + source.slice(edit.end);
}
