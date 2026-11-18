// Low-level TypeScript AST helpers for reading and editing component prop
// declarations. No filesystem access, no IPC — pure source manipulation.

import ts from 'typescript';
import { err, ok, type Result } from '../../shared/result.ts';

export interface SourceEdit {
  start: number;
  end: number;
  replacement: string;
}

export interface FrontmatterSpan {
  text: string;
  start: number;
  end: number;
}

/** Extracts the frontmatter block (between `---`) from an Astro source string. */
export function extractFrontmatter(source: string): FrontmatterSpan | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source);
  if (!match || match.index !== 0) return null;
  const text = match[1] ?? '';
  const start = match[0].indexOf(text);
  return { text, start, end: start + text.length };
}

/** Substitutes new frontmatter text into the full Astro source. */
export function replaceFrontmatter(source: string, frontmatter: string): string {
  const span = extractFrontmatter(source);
  if (!span) {
    return `---\n${frontmatter}\n---\n${source}`;
  }
  return source.slice(0, span.start) + frontmatter + source.slice(span.end);
}

/** Collects every AST node of the given `kind` from `file`. */
export function syntaxNodes<T extends ts.Node>(file: ts.SourceFile, kind: ts.SyntaxKind): T[] {
  const results: T[] = [];
  function visit(node: ts.Node) {
    // eslint-disable-next-line local/no-unvalidated-assertion
    if (node.kind === kind) results.push(node as T);
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(file, visit);
  return results;
}

/** Returns true when the variable declaration is `const { … } = Astro.props`. */
export function isAstroProps(decl: ts.VariableDeclaration): boolean {
  if (!decl.initializer) return false;
  let init: ts.Expression = decl.initializer;
  // Unwrap `as` / parentheses that wrap Astro.props.
  for (let depth = 0; depth < 8; depth++) {
    if (ts.isAsExpression(init) || ts.isParenthesizedExpression(init)) {
      init = init.expression;
      continue;
    }
    break;
  }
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

/** Applies edits back-to-front so earlier ranges stay valid. */
export function applySourceEdits(source: string, edits: readonly SourceEdit[]): string {
  let output = source;
  let boundary = source.length;
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
    if (edit.start < 0 || edit.end < edit.start || edit.end > boundary) {
      throw new Error('Source edits overlap or are out of range');
    }
    output = applySourceEdit(output, edit);
    boundary = edit.start;
  }
  return output;
}

/** Returns a human-readable TypeScript syntax error, or undefined if clean. */
export function syntaxError(source: string): string | undefined {
  const result = ts.transpileModule(source, {
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      isolatedModules: true,
      jsx: ts.JsxEmit.Preserve,
    },
  });
  const diagnostic = result.diagnostics?.find(
    (item) => item.category === ts.DiagnosticCategory.Error
  );
  return diagnostic ? ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n') : undefined;
}

/** Validates that `type` is one type and `expression` (if present) is one expression. */
export function validatePropertyCode(type: string, expression = ''): Result<void> {
  if (!type.trim()) {
    return err({ code: 'type', message: 'Enter a TypeScript type.' });
  }
  const typeSource = `type PropertyType = ${type};`;
  const typeFile = ts.createSourceFile('type.ts', typeSource, ts.ScriptTarget.Latest, true);
  const declaration = typeFile.statements[0];
  if (typeFile.statements.length !== 1 || !declaration || !ts.isTypeAliasDeclaration(declaration)) {
    return err({ code: 'type', message: 'Enter one TypeScript type, without declarations.' });
  }
  const typeErr = syntaxError(typeSource);
  if (typeErr) {
    return err({ code: 'type', message: typeErr });
  }
  if (expression.trim()) {
    const expressionSource = `const value = (${expression});`;
    const expressionFile = ts.createSourceFile(
      'default.ts',
      expressionSource,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS
    );
    if (expressionFile.statements.length !== 1) {
      return err({
        code: 'default',
        message: 'Enter one default expression, without declarations.',
      });
    }
    const expressionErr = syntaxError(expressionSource);
    if (expressionErr) {
      return err({ code: 'default', message: expressionErr });
    }
  }
  return ok(undefined);
}

/** Wraps a default expression in parens when it contains a top-level comma. */
export function defaultExpression(source: string): string {
  const syntax = ts.createSourceFile(
    'default.ts',
    `const value = (${source});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  let comma = false;
  function visit(node: ts.Node) {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.CommaToken) {
      comma = true;
      return;
    }
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(syntax, visit);
  return comma ? `(${source})` : source;
}

/** Builds a literal-union type string from option values. */
export function optionsTypeString(options: readonly string[]): string {
  return options
    .map((value) => (/^-?\d+(\.\d+)?$/.test(value) ? value : JSON.stringify(value)))
    .join(' | ');
}

/** The inverse of `optionsTypeString` — the option values a simple literal
 *  union type was built from, or null when `type` isn't one (an imported
 *  type, `string`, a non-literal member, …) and can't be diffed for renames. */
export function parseOptionValues(type: string): string[] | null {
  const parts = type.split('|').map((p) => p.trim());
  if (!parts.length || parts.some((p) => !p)) return null;
  const values: string[] = [];
  for (const part of parts) {
    if (/^-?\d+(\.\d+)?$/.test(part)) {
      values.push(part);
      continue;
    }
    try {
      const parsed = JSON.parse(part.replace(/^'([\s\S]*)'$/, '"$1"'));
      if (typeof parsed !== 'string') return null;
      values.push(parsed);
    } catch {
      return null;
    }
  }
  return values;
}
