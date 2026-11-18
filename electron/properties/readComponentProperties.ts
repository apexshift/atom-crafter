// Pure parser: Astro source → ComponentProperties. No filesystem, no IPC.

import ts from 'typescript';
import type { ComponentProperties, ComponentProperty, PropertyEditing } from '../../shared/componentProperties.ts';
import { extractFrontmatter, isAstroProps } from './propertySyntax.ts';
import { getPropertyEditing } from './propertyContracts.ts';

function typeNodeText(node: ts.TypeNode | undefined, file: ts.SourceFile): string {
  if (!node) return 'unknown';
  return node.getText(file);
}

function jsDocDescription(node: ts.PropertySignature): string | undefined {
  const docs = ts.getJSDocCommentsAndTags(node);
  for (const doc of docs) {
    if (ts.isJSDoc(doc) && doc.comment) {
      const text =
        typeof doc.comment === 'string'
          ? doc.comment
          : doc.comment.map((p: ts.JSDocComment) => (typeof p === 'string' ? p : p.text)).join('');
      const trimmed = text.trim();
      if (trimmed) return trimmed;
    }
  }
  return undefined;
}

function collectDefaults(file: ts.SourceFile): Map<string, string> {
  const out = new Map<string, string>();
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && isAstroProps(node)) {
      if (ts.isObjectBindingPattern(node.name)) {
        for (const el of node.name.elements) {
          if (
            ts.isBindingElement(el) &&
            !el.dotDotDotToken &&
            ts.isIdentifier(el.name) &&
            el.initializer
          ) {
            out.set(el.name.text, el.initializer.getText(file));
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(file, visit);
  return out;
}

/** Returns true when `const { … } = Astro.props` uses rest elements or
 *  nested binding patterns — patterns the panel can't safely rewrite. */
function hasComplexDestructure(file: ts.SourceFile): boolean {
  let complex = false;
  function visit(node: ts.Node) {
    if (complex) return;
    if (ts.isVariableDeclaration(node) && isAstroProps(node)) {
      if (!ts.isObjectBindingPattern(node.name)) {
        complex = true;
        return;
      }
      for (const el of node.name.elements) {
        if (!ts.isBindingElement(el) || !ts.isIdentifier(el.name) || el.dotDotDotToken) {
          complex = true;
          return;
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(file, visit);
  return complex;
}

function extractMembers(
  members: ts.NodeArray<ts.TypeElement>,
  file: ts.SourceFile,
  defaults: Map<string, string>,
  editing: PropertyEditing
): ComponentProperty[] {
  const props: ComponentProperty[] = [];
  for (const member of members) {
    if (!ts.isPropertySignature(member) || !ts.isIdentifier(member.name)) continue;
    const name = member.name.text;
    const type = typeNodeText(member.type, file);
    const optional = member.questionToken !== undefined;
    const readonly =
      member.modifiers?.some((m) => m.kind === ts.SyntaxKind.ReadonlyKeyword) ?? false;
    const defaultValue = defaults.get(name);
    const description = jsDocDescription(member);
    const prop: ComponentProperty = { name, type, optional, readonly, editing };
    if (defaultValue !== undefined) prop.defaultValue = defaultValue;
    if (description !== undefined) prop.description = description;
    props.push(prop);
  }
  return props;
}

export function readComponentProperties(source: string): ComponentProperties {
  const fm = extractFrontmatter(source);
  const frontmatter = fm?.text ?? '';

  const file = ts.createSourceFile('props.ts', frontmatter, ts.ScriptTarget.ESNext, true);

  const propsDecls: Array<ts.InterfaceDeclaration | ts.TypeAliasDeclaration> = [];
  function visit(node: ts.Node) {
    if (ts.isInterfaceDeclaration(node) && node.name.text === 'Props') {
      propsDecls.push(node);
    } else if (ts.isTypeAliasDeclaration(node) && node.name.text === 'Props') {
      propsDecls.push(node);
    }
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(file, visit);

  // No local Props declaration — if Astro.props is used, the type is imported
  if (propsDecls.length === 0) {
    const usesAstroProps = frontmatter.includes('Astro.props');
    return { props: [], frontmatter, advanced: usesAstroProps };
  }

  // Non-literal type alias (reference, union, intersection, …) can't be walked
  // without resolving external types — surface nothing rather than a partial view
  const nonLiteralAlias = propsDecls.every(
    (d) => ts.isTypeAliasDeclaration(d) && !ts.isTypeLiteralNode(d.type)
  );
  if (nonLiteralAlias) {
    return { props: [], frontmatter, advanced: true };
  }

  const defaults = collectDefaults(file);
  const complex = hasComplexDestructure(file);

  // Advanced when: multiple declarations, generics, or complex destructure.
  // Props are still surfaced so the panel can display (but not rewrite) them.
  const hasMultiple = propsDecls.length > 1;
  const hasGenerics = propsDecls.some((d) => (d.typeParameters?.length ?? 0) > 0);
  const advanced = hasMultiple || hasGenerics || complex;
  const editing = getPropertyEditing(advanced);

  // Merge members from all declarations (TypeScript itself merges interfaces).
  const seen = new Set<string>();
  const props: ComponentProperty[] = [];
  for (const decl of propsDecls) {
    let members: ts.NodeArray<ts.TypeElement> | undefined;
    if (ts.isInterfaceDeclaration(decl)) {
      members = decl.members;
    } else if (ts.isTypeAliasDeclaration(decl) && ts.isTypeLiteralNode(decl.type)) {
      members = decl.type.members;
    }
    if (!members) continue;
    for (const prop of extractMembers(members, file, defaults, editing)) {
      if (!seen.has(prop.name)) {
        seen.add(prop.name);
        props.push(prop);
      }
    }
  }

  return { props, frontmatter, advanced };
}
