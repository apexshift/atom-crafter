// Source-line pointers for each prop — used by the editor to highlight the
// declaration when a prop field is focused. Pure function, no I/O.

import ts from 'typescript';
import type { ComponentProperty, PropertyOrigin } from '../../shared/componentProperties.ts';

/** Returns the line/column of each named prop's declaration in `file`. */
export function getPropertyOrigins(
  file: ts.SourceFile,
  props: ComponentProperty[]
): PropertyOrigin[] {
  const nameSet = new Set(props.map((p) => p.name));
  const origins: PropertyOrigin[] = [];

  function visit(node: ts.Node) {
    if (ts.isPropertySignature(node) && ts.isIdentifier(node.name)) {
      const name = node.name.text;
      if (nameSet.has(name) && !origins.some((o) => o.name === name)) {
        const pos = file.getLineAndCharacterOfPosition(node.getStart(file));
        origins.push({ name, line: pos.line, column: pos.character });
      }
    }
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(file, visit);
  return origins;
}
