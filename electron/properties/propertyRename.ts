// Pure editor: rewrites one file's source so a component prop rename lands
// everywhere that file uses it — the consumer's call sites, and (for the
// component's own definition file) its `Astro.props`/`Props[...]` accesses.
// No filesystem access; componentPropertiesIpc.ts applies the results.

import ts from 'typescript';
import { parse } from '@astrojs/compiler/sync';
import type {
  AttributeNode,
  ComponentNode,
  CustomElementNode,
  ElementNode,
  Node,
  ParentNode,
} from '@astrojs/compiler/types';
import { err, ok, type Result } from '../../shared/result.ts';
import {
  applySourceEdits,
  extractFrontmatter,
  isAstroProps,
  parseOptionValues,
  replaceFrontmatter,
  type SourceEdit,
} from './propertySyntax.ts';

export interface PropertyRename {
  from: string;
  to: string;
}

function hasChildren(node: Node): node is ParentNode {
  // eslint-disable-next-line local/no-unvalidated-assertion
  return Array.isArray((node as ParentNode).children);
}

type TagNode = ElementNode | ComponentNode | CustomElementNode;

function isComponentLike(node: Node): node is TagNode {
  return node.type === 'component' || node.type === 'element' || node.type === 'custom-element';
}

/** Depth-first walk over every node the compiler produced, including nodes
 *  nested inside `{expressions}` (`{items.map(i => <Card />)}`). */
function walk(nodes: Node[], visit: (node: Node) => void): void {
  for (const node of nodes) {
    visit(node);
    if (hasChildren(node)) walk(node.children, visit);
  }
}

/** The source span an attribute's own name occupies. Every attribute kind's
 *  position points at the start of its name (or, for `spread`, the start of
 *  the spread expression right after `{...`) — see propertyRename.test.ts for
 *  the parser behaviour this relies on. */
function nameSpan(attr: AttributeNode): { start: number; end: number } | null {
  const start = attr.position?.start.offset;
  if (start === undefined) return null;
  return { start, end: start + attr.name.length };
}

interface ElementEdit {
  element: TagNode;
  attr: AttributeNode;
}

interface AttributeMatches {
  matches: ElementEdit[];
  /** True when a matched-name element spreads its attributes dynamically —
   *  the rename can't tell whether the spread includes this prop. */
  hasSpread: boolean;
}

/** Every attribute named `attrName` on an element whose tag is in `names`,
 *  or an error when the file can't be safely rewritten. */
function matchingAttributes(
  source: string,
  names: readonly string[],
  attrName: string
): Result<AttributeMatches> {
  const { ast, diagnostics } = parse(source, { position: true });
  // DiagnosticSeverity.Error === 1. That enum lives at '@astrojs/compiler/types',
  // a types-only subpath with no runtime module to import the value from.
  const hasError = diagnostics.some((d) => d.severity === 1);
  if (hasError) {
    return err({ code: 'parse', message: 'This file has a syntax error and could not be parsed.' });
  }

  const nameSet = new Set(names);
  const matches: ElementEdit[] = [];
  let hasSpread = false;
  walk(ast.children, (node) => {
    if (!isComponentLike(node) || !nameSet.has(node.name)) return;
    if (node.attributes.some((a) => a.kind === 'spread')) {
      hasSpread = true;
      return;
    }
    for (const attr of node.attributes) {
      if (attr.name === attrName) matches.push({ element: node, attr });
    }
  });
  return ok({ matches, hasSpread });
}

/** Renames every `<Component attrName=… />` call site to the new attribute
 *  name, and — for the component's own definition file (`owner: true`) —
 *  every `Astro.props.attrName` access and `Props["attrName"]` indexed type
 *  reference in the frontmatter. */
export function renameComponentReferences(
  source: string,
  names: readonly string[],
  rename: PropertyRename,
  owner: boolean
): Result<string> {
  const attrMatches = matchingAttributes(source, names, rename.from);
  if (!attrMatches.ok) return attrMatches;

  if (attrMatches.value.hasSpread) {
    return err({
      code: 'spread',
      message: 'A component using this prop spreads its attributes dynamically. Update it manually first.',
    });
  }

  const collision = attrMatches.value.matches.some((m) =>
    m.element.attributes.some((a) => a.name === rename.to && a.kind !== 'spread')
  );
  if (collision) {
    return err({
      code: 'collision',
      message: `"${rename.to}" is already used on a call site of this component.`,
    });
  }

  const edits: SourceEdit[] = [];
  for (const { attr } of attrMatches.value.matches) {
    const span = nameSpan(attr);
    if (!span) continue;
    if (attr.kind === 'shorthand') {
      // `{name}` is shorthand for `name={name}` — renaming just the name
      // would change what value gets passed, not just its label.
      edits.push({
        start: span.start - 1,
        end: span.end + 1,
        replacement: `${rename.to}={${attr.name}}`,
      });
    } else {
      edits.push({ start: span.start, end: span.end, replacement: rename.to });
    }
  }

  let next = applySourceEdits(source, edits);

  if (owner) {
    const frontmatterEdit = renameDefinitionFrontmatter(next, rename);
    if (!frontmatterEdit.ok) return frontmatterEdit;
    next = frontmatterEdit.value;
  }

  return ok(next);
}

/** Every place the definition file's own frontmatter names the prop:
 *  - the `interface Props` / `type Props` member declaration
 *  - the `const { propName } = Astro.props` destructure key — only the
 *    public key changes; where the local variable already differs from the
 *    prop name (`{ propName: local }`, or plain `{ propName }` keeping its
 *    own identifier as the local name), every existing reference to that
 *    local variable elsewhere in the file keeps working untouched
 *  - `Astro.props.propName` property accesses
 *  - `Props["propName"]` indexed type references
 *  A prop with no local Props declaration (advanced/imported type) leaves
 *  nothing here to rewrite — same shape editPropertyDefinition itself
 *  refuses to touch. */
function renameDefinitionFrontmatter(source: string, rename: PropertyRename): Result<string> {
  const span = extractFrontmatter(source);
  if (!span) return ok(source);

  const file = ts.createSourceFile('component.ts', span.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: SourceEdit[] = [];

  for (const statement of file.statements) {
    const container =
      ts.isInterfaceDeclaration(statement) && statement.name.text === 'Props'
        ? statement
        : ts.isTypeAliasDeclaration(statement) &&
            statement.name.text === 'Props' &&
            ts.isTypeLiteralNode(statement.type)
          ? statement.type
          : undefined;
    if (!container) continue;
    for (const member of container.members) {
      if (ts.isPropertySignature(member) && ts.isIdentifier(member.name) && member.name.text === rename.from) {
        edits.push({ start: member.name.getStart(file), end: member.name.end, replacement: rename.to });
      }
    }
  }

  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && isAstroProps(node) && ts.isObjectBindingPattern(node.name)) {
      for (const el of node.name.elements) {
        if (!ts.isBindingElement(el) || el.dotDotDotToken) continue;
        const key = el.propertyName ?? el.name;
        if (!ts.isIdentifier(key) || key.text !== rename.from) continue;
        if (el.propertyName) {
          edits.push({ start: el.propertyName.getStart(file), end: el.propertyName.end, replacement: rename.to });
        } else {
          // Shorthand `{ propName }` → `{ newName: propName }`: the local
          // variable keeps its old name, so every other reference to it in
          // this file's frontmatter and template stays valid.
          const start = el.name.getStart(file);
          edits.push({ start, end: start, replacement: `${rename.to}: ` });
        }
      }
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'Astro' &&
      node.expression.name.text === 'props' &&
      node.name.text === rename.from
    ) {
      edits.push({ start: node.name.getStart(file), end: node.name.end, replacement: rename.to });
    }
    if (
      ts.isIndexedAccessTypeNode(node) &&
      ts.isTypeReferenceNode(node.objectType) &&
      ts.isIdentifier(node.objectType.typeName) &&
      node.objectType.typeName.text === 'Props' &&
      ts.isLiteralTypeNode(node.indexType) &&
      ts.isStringLiteral(node.indexType.literal) &&
      node.indexType.literal.text === rename.from
    ) {
      const literal = node.indexType.literal;
      edits.push({ start: literal.getStart(file) + 1, end: literal.end - 1, replacement: rename.to });
    }
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(file, visit);

  if (!edits.length) return ok(source);
  const frontmatter = applySourceEdits(span.text, edits);
  return ok(replaceFrontmatter(source, frontmatter));
}

export interface OptionValueRename {
  from: string;
  to: string;
}

/** Rewrites the string literals passed to `propName` across a file's call
 *  sites when a literal-union's option values are renamed (e.g. `'sm'` →
 *  `'small'`) — the values, not the attribute name.
 *
 *  Takes every rename for this prop at once and applies them in a single
 *  pass over the original attribute values, rather than one `renames` entry
 *  at a time: a rotation like `'a'|'b'|'c'` → `'b'|'c'|'a'` is 3 renames
 *  (a→b, b→c, c→a), and applying those sequentially against the same source
 *  would chain — a→b's own output would then match b→c, and so on — turning
 *  every call site into the same value instead of rotating them. */
export function renameComponentOptionValues(
  source: string,
  names: readonly string[],
  propName: string,
  renames: readonly OptionValueRename[]
): Result<string> {
  const attrMatches = matchingAttributes(source, names, propName);
  if (!attrMatches.ok) return attrMatches;

  if (attrMatches.value.hasSpread) {
    return err({
      code: 'spread',
      message: 'A component using this prop spreads its attributes dynamically. Update it manually first.',
    });
  }

  const toByFrom = new Map(renames.map((r) => [r.from, r.to]));
  const edits: SourceEdit[] = [];
  for (const { attr } of attrMatches.value.matches) {
    const nameEnd = attr.position?.start.offset;
    if (nameEnd === undefined) continue;
    const scanFrom = nameEnd + attr.name.length;

    if (attr.kind === 'quoted' && attr.raw) {
      const to = toByFrom.get(attr.value);
      if (to === undefined) continue;
      const quote = attr.raw[0] === "'" ? "'" : '"';
      // `name = "value"` — search rather than assume no whitespace around
      // `=`, which is what the panel writes but not what everyone types.
      const valueStart = source.indexOf(attr.raw, scanFrom);
      if (valueStart === -1) continue;
      edits.push({
        start: valueStart,
        end: valueStart + attr.raw.length,
        replacement: `${quote}${to}${quote}`,
      });
    } else if (attr.kind === 'expression') {
      const literal = stringLiteralMatch(attr.value, toByFrom);
      if (!literal) continue;
      // `attr.value` is the exact source between `{` and `}`, whitespace and
      // all — find the brace rather than assume `name={` has no gap, and
      // replace only the literal's own span so any padding inside the
      // braces (`{ 'sm' }`) survives the rename.
      const brace = source.indexOf('{', scanFrom);
      if (brace === -1) continue;
      const leading = attr.value.length - attr.value.trimStart().length;
      const trimmed = attr.value.trim();
      const literalStart = brace + 1 + leading;
      edits.push({
        start: literalStart,
        end: literalStart + trimmed.length,
        replacement: `${literal.quote}${literal.to}${literal.quote}`,
      });
    }
  }

  if (!edits.length) return ok(source);
  return ok(applySourceEdits(source, edits));
}

/** The option-value renames a literal-union edit implies — same-position
 *  values that changed between the old and new type, when both are simple
 *  literal unions of the same length. A reorder or an add/remove isn't a
 *  rename and yields nothing here; the type edit alone already covers it. */
export function diffOptionRenames(oldType: string, newOptions: readonly string[]): OptionValueRename[] {
  const oldValues = parseOptionValues(oldType);
  if (!oldValues || oldValues.length !== newOptions.length) return [];
  const renames: OptionValueRename[] = [];
  for (let i = 0; i < oldValues.length; i++) {
    const from = oldValues[i];
    const to = newOptions[i];
    // Lengths match; skip a hole rather than emit an undefined side.
    if (from === undefined || to === undefined) continue;
    if (from !== to) renames.push({ from, to });
  }
  return renames;
}

/** When `expression` is exactly one string literal that's a key in
 *  `toByFrom` — not e.g. `'sm' + suffix` or a variable — its replacement
 *  value and quote char; null otherwise. */
function stringLiteralMatch(
  expression: string,
  toByFrom: ReadonlyMap<string, string>
): { to: string; quote: string } | null {
  const trimmed = expression.trim();
  const file = ts.createSourceFile('expr.ts', `(${trimmed})`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const statement = file.statements[0];
  if (!statement || !ts.isExpressionStatement(statement)) return null;
  let expr = statement.expression;
  if (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (!ts.isStringLiteral(expr)) return null;
  const to = toByFrom.get(expr.text);
  if (to === undefined) return null;
  return { to, quote: trimmed[0] === "'" ? "'" : '"' };
}
