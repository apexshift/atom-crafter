// Pure editor: Astro source + PropertyChange → Result<string>.
// Position-based text edits on frontmatter only. No filesystem, no IPC.

import ts from 'typescript';
import {
  MAX_PROP_COUNT,
  type PropertyChange,
} from '../../shared/componentProperties.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { readComponentProperties } from './readComponentProperties.ts';
import {
  applySourceEdits,
  defaultExpression,
  extractFrontmatter,
  isAstroProps,
  optionsTypeString,
  replaceFrontmatter,
  syntaxError,
  validatePropertyCode,
  type SourceEdit,
} from './propertySyntax.ts';

interface Definitions {
  source: string;
  frontmatter: string;
  file: ts.SourceFile;
  members: ts.PropertySignature[];
  bindings: ts.BindingElement[];
  patterns: ts.ObjectBindingPattern[];
  container: ts.InterfaceDeclaration | ts.TypeLiteralNode | undefined;
  advanced: boolean;
  readType: (type: ts.TypeNode) => string;
}

export function editPropertyDefinition(
  source: string,
  change: PropertyChange
): Result<string> {
  const definitions = readDefinitions(source);

  if (change.kind === 'source') {
    const error = syntaxError(change.source);
    if (error) {
      return err({ code: 'syntax', message: error });
    }
    const next = change.source.replace(/\s*$/, '\n');
    return ok(replaceFrontmatter(definitions.source, next));
  }

  if (definitions.advanced) {
    return err({
      code: 'advanced',
      message: 'This Props type is too complex to edit safely. Edit it in source.',
    });
  }

  if (change.kind === 'order') {
    return reorderDefinitions(definitions, change.names);
  }
  if (change.kind === 'options') {
    return saveDefinitionOptions(definitions, change.name, optionsTypeString(change.options));
  }
  if (change.kind === 'remove') {
    return removeDefinition(definitions, change.name);
  }
  // save — name exists → edit in place; missing → add
  return saveDefinition(definitions, change);
}

function readDefinitions(source: string): Definitions {
  const span = extractFrontmatter(source);
  const frontmatter = span?.text ?? '';
  const file = ts.createSourceFile(
    'component.ts',
    frontmatter,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );

  const declarations = file.statements.filter(
    (statement): statement is ts.InterfaceDeclaration | ts.TypeAliasDeclaration =>
      (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
      statement.name.text === 'Props'
  );
  const declaration = declarations[0];
  const container = definitionContainer(declaration);
  const members = container?.members.filter(ts.isPropertySignature) ?? [];

  const patterns: ts.ObjectBindingPattern[] = [];
  const bindings: ts.BindingElement[] = [];
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && isAstroProps(node)) {
      if (ts.isObjectBindingPattern(node.name)) {
        patterns.push(node.name);
        for (const el of node.name.elements) {
          if (ts.isBindingElement(el) && !el.dotDotDotToken) {
            bindings.push(el);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(file, visit);

  const imported = file.statements.some(
    (statement) =>
      ts.isImportDeclaration(statement) && statement.importClause?.getText().match(/\bProps\b/)
  );
  const advanced =
    declarations.length > 1 ||
    imported ||
    (declaration !== undefined &&
      ts.isTypeAliasDeclaration(declaration) &&
      (declaration.typeParameters !== undefined || !ts.isTypeLiteralNode(declaration.type))) ||
    (container !== undefined &&
      ts.isInterfaceDeclaration(container) &&
      container.typeParameters !== undefined) ||
    members.some((member) => !ts.isIdentifier(member.name)) ||
    bindings.some((binding) => !ts.isIdentifier(binding.name)) ||
    patterns.length > 1;

  return {
    source,
    frontmatter,
    file,
    members,
    bindings,
    patterns,
    container,
    advanced,
    readType: (type) => type.getText(file),
  };
}

function definitionContainer(
  declaration: ts.InterfaceDeclaration | ts.TypeAliasDeclaration | undefined
): ts.InterfaceDeclaration | ts.TypeLiteralNode | undefined {
  if (!declaration) return undefined;
  if (ts.isInterfaceDeclaration(declaration)) return declaration;
  if (ts.isTypeLiteralNode(declaration.type)) return declaration.type;
  return undefined;
}

function memberName(member: ts.PropertySignature): string | undefined {
  return ts.isIdentifier(member.name) ? member.name.text : undefined;
}

function bindingName(binding: ts.BindingElement): string | undefined {
  const name = binding.propertyName ?? binding.name;
  return ts.isIdentifier(name) ? name.text : undefined;
}

/** Build a `kind: 'save'` change, omitting optional keys when absent. */
function toSaveChange(p: {
  name: string;
  type: string;
  optional: boolean;
  readonly?: boolean;
  defaultValue?: string;
  description?: string;
}): Extract<PropertyChange, { kind: 'save' }> {
  const change: Extract<PropertyChange, { kind: 'save' }> = {
    kind: 'save',
    name: p.name,
    type: p.type,
    optional: p.optional,
  };
  if (p.readonly !== undefined) change.readonly = p.readonly;
  if (p.defaultValue !== undefined) change.defaultValue = p.defaultValue;
  if (p.description !== undefined) change.description = p.description;
  return change;
}

// Returns the property line(s) for one definition — indented but without a
// leading newline. Callers prepend '\n' to separate from whatever precedes.
function renderDefinition(
  change: Extract<PropertyChange, { kind: 'save' }>,
  typeText: string,
  readonly: boolean
): string {
  const doc = change.description?.trim() ?? '';
  const description = doc
    ? `  /** ${doc.replace(/\*\//g, '* /').replace(/\n/g, '\n   * ')} */\n`
    : '';
  const readonlyPrefix = readonly ? 'readonly ' : '';
  return (
    `${description}  ${readonlyPrefix}${change.name}` +
    `${change.optional ? '?' : ''}: ${typeText};`
  );
}

function saveDefinition(
  definitions: Definitions,
  change: Extract<PropertyChange, { kind: 'save' }>
): Result<string> {
  const valid = validatePropertyCode(change.type, change.defaultValue ?? '');
  if (!valid.ok) return valid;

  const snapshot = readComponentProperties(definitions.source);
  const existing = snapshot.props.find((p) => p.name === change.name);
  if (!existing && snapshot.props.length >= MAX_PROP_COUNT) {
    return err({ code: 'limit', message: 'The component property limit has been reached.' });
  }
  // Explicit `readonly` on the change wins; otherwise keep the existing modifier.
  const readonly = change.readonly ?? existing?.readonly ?? false;

  const member = definitions.members.find((item) => memberName(item) === change.name);
  const edits: SourceEdit[] = [];

  if (member) {
    const typeText =
      member.type && change.type === definitions.readType(member.type)
        ? member.type.getText(definitions.file)
        : change.type;
    edits.push({
      start: member.getFullStart(),
      end: member.end,
      replacement: '\n' + renderDefinition(change, typeText, readonly),
    });
  } else if (definitions.container) {
    edits.push({
      start: definitions.container.end - 1,
      end: definitions.container.end - 1,
      // The source already has '\n' before '}'; prepend none here so there is
      // no blank line between consecutive properties (#625).
      replacement: renderDefinition(change, change.type, readonly) + '\n',
    });
  } else {
    const fields = snapshot.props;
    const rendered = [...fields.map((p) => toSaveChange(p)), change]
      .map((p) => '\n' + renderDefinition(p, p.type, p.readonly ?? false))
      .join('');
    edits.push({
      start: 0,
      end: 0,
      replacement: `interface Props {${rendered}\n}\n`,
    });
  }

  const binding = saveDefinitionBinding(definitions, change);
  if (!binding.ok) return binding;
  edits.push(...binding.value);

  const frontmatter = applySourceEdits(definitions.frontmatter, edits);
  const error = syntaxError(frontmatter);
  if (error) {
    return err({ code: 'syntax', message: error });
  }
  return ok(replaceFrontmatter(definitions.source, frontmatter));
}

function saveDefinitionOptions(
  definitions: Definitions,
  name: string,
  type: string
): Result<string> {
  const property = readComponentProperties(definitions.source).props.find((p) => p.name === name);
  if (!property) {
    return err({ code: 'missing', message: 'This property no longer exists. Reload the panel.' });
  }
  return saveDefinition(definitions, toSaveChange({ ...property, type }));
}

function saveDefinitionBinding(
  definitions: Definitions,
  change: Extract<PropertyChange, { kind: 'save' }>
): Result<readonly SourceEdit[]> {
  const binding = definitions.bindings.find((item) => bindingName(item) === change.name);
  const fallback = change.defaultValue?.trim()
    ? ` = ${defaultExpression(change.defaultValue.trim())}`
    : '';

  if (binding) {
    const local = binding.name.getText(definitions.file);
    const name = local === change.name ? change.name : `${change.name}: ${local}`;
    return ok([{ start: binding.getStart(definitions.file), end: binding.end, replacement: name + fallback }]);
  }

  // Editing an existing member with no default and no binding — nothing to add
  if (!fallback && definitions.members.some((m) => memberName(m) === change.name)) {
    return ok([]);
  }

  const pattern = definitions.patterns[0];
  if (pattern) {
    const first = pattern.elements[0];
    const position = first?.getStart(definitions.file) ?? pattern.end - 1;
    return ok([
      {
        start: position,
        end: position,
        replacement: `${change.name}${fallback}${first ? ', ' : ''}`,
      },
    ]);
  }

  const position = definitions.frontmatter.length;
  return ok([
    {
      start: position,
      end: position,
      replacement: `\nconst { ${change.name}${fallback} } = Astro.props;\n`,
    },
  ]);
}

function reorderDefinitions(definitions: Definitions, names: readonly string[]): Result<string> {
  const fields = readComponentProperties(definitions.source).props;
  if (
    new Set(names).size !== names.length ||
    names.length !== fields.length ||
    names.some((name) => !fields.some((field) => field.name === name))
  ) {
    return err({
      code: 'order',
      message: 'Reorder must include every declared property exactly once.',
    });
  }

  const chunks = new Map(fields.map((field) => [
    field.name,
    '\n' + renderDefinition(toSaveChange(field), field.type, field.readonly),
  ]));
  for (const member of definitions.members) {
    const name = memberName(member);
    if (!name) continue;
    chunks.set(name, definitions.frontmatter.slice(member.getFullStart(), member.end));
  }

  const text = names.map((name) => {
    const chunk = chunks.get(name);
    if (chunk === undefined) throw new Error(`Missing chunk for ${name}`);
    return chunk;
  }).join('');

  const container = definitions.container;
  if (!container) {
    return ok(
      replaceFrontmatter(definitions.source, `interface Props {${text}\n}\n${definitions.frontmatter}`)
    );
  }

  const first = definitions.members[0];
  const last = definitions.members[definitions.members.length - 1];
  return ok(
    replaceFrontmatter(
      definitions.source,
      applySourceEdits(definitions.frontmatter, [
        {
          start: first?.getFullStart() ?? container.end - 1,
          end: last?.end ?? container.end - 1,
          replacement: text,
        },
      ])
    )
  );
}

function removeDefinition(definitions: Definitions, name: string): Result<string> {
  const member = definitions.members.find((item) => memberName(item) === name);
  const binding = definitions.bindings.find((item) => bindingName(item) === name);
  if (!member && !binding) {
    return err({ code: 'missing', message: 'Property not found.' });
  }

  const edits: SourceEdit[] = member
    ? [{ start: member.getFullStart(), end: member.end, replacement: '' }]
    : [];

  if (binding) {
    const pattern = definitions.patterns.find((item) => item.elements.includes(binding));
    if (!pattern) {
      return err({ code: 'missing', message: 'Property binding not found.' });
    }
    const index = pattern.elements.indexOf(binding);
    const next = pattern.elements[index + 1];
    const previous = pattern.elements[index - 1];
    edits.push({
      start: next ? binding.getStart(definitions.file) : previous?.end ?? binding.getStart(definitions.file),
      end: next?.getStart(definitions.file) ?? binding.end,
      replacement: '',
    });
  }

  const frontmatter = applySourceEdits(definitions.frontmatter, edits);
  const output = replaceFrontmatter(definitions.source, frontmatter);
  const local = binding ? binding.name.getText(definitions.file) : name;
  const escaped = local.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Only the template body counts as "in use" — leftover frontmatter tokens
  // after the member/binding edits are not live references.
  const template = templateBody(output);
  if (new RegExp(`(^|[^\\w$])${escaped}([^\\w$]|$)`).test(template)) {
    return err({
      code: 'in-use',
      message: 'This property is still referenced. Remove its component usages before deleting it.',
    });
  }
  return ok(output);
}

/** Source after the closing frontmatter fence, or the whole file if none. */
function templateBody(source: string): string {
  const match = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(source);
  return match ? source.slice(match[0].length) : source;
}
