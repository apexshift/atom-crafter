import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ModuleKind,
  ModuleResolutionKind,
  Node,
  Project,
  QuoteKind,
  ScriptTarget,
  SyntaxKind,
  VariableDeclarationKind,
  ts,
  type BindingElement,
  type CallExpression,
  type ExportDeclaration,
  type Expression,
  type Identifier,
  type ImportDeclaration,
  type ObjectBindingPattern,
  type PropertyAccessExpression,
  type SourceFile,
  type VariableDeclaration,
  type VariableStatement,
} from 'ts-morph';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

type NameUse = {
  exportName: string;
  local: string;
  kind: 'binding' | 'access';
  binding?: BindingElement;
  access?: PropertyAccessExpression;
};

type Demand =
  | { kind: 'names'; uses: NameUse[] }
  | { kind: 'opaque'; detail: string };

type MovedMap = Map<string, Map<string, string>>;

const project = new Project({
  manipulationSettings: { quoteKind: QuoteKind.Single },
  compilerOptions: {
    allowJs: true,
    allowImportingTsExtensions: true,
    noEmit: true,
    module: ModuleKind.ESNext,
    moduleResolution: ModuleResolutionKind.Bundler,
    target: ScriptTarget.ESNext,
    jsx: ts.JsxEmit.React,
    esModuleInterop: true,
    strict: false,
  },
  skipAddingFilesFromTsConfig: true,
});

project.addSourceFilesAtPaths([
  'electron-main/**/*.ts',
  'engine/**/*.ts',
  'shared/**/*.ts',
  'electron-renderer/**/*.ts',
  'electron-renderer/**/*.tsx',
  'test/**/*.ts',
  'test/**/*.tsx',
  'scripts/**/*.ts',
  'scripts/**/*.js',
  'scripts/**/*.mjs',
]);

const byPath = new Map<string, SourceFile>();
for (const sourceFile of project.getSourceFiles()) {
  byPath.set(path.normalize(sourceFile.getFilePath()), sourceFile);
}

function rel(filePath: string): string {
  return path.relative(root, filePath).split(path.sep).join('/');
}

function isEngine(filePath: string): boolean {
  const relative = rel(filePath);
  return relative === 'engine' || relative.startsWith('engine/');
}

function lookup(abs: string): SourceFile | undefined {
  return byPath.get(path.normalize(abs));
}

function specifierTo(fromFile: string, toFile: string, like: string): string {
  let relative = path.relative(path.dirname(fromFile), toFile).split(path.sep).join('/');
  if (!relative.startsWith('.')) relative = `./${relative}`;
  if (!/\.[cm]?[jt]sx?$/.test(like)) relative = relative.replace(/\.[cm]?[jt]sx?$/, '');
  return relative;
}

function usesEsm(sourceFile: SourceFile): boolean {
  const ext = path.extname(sourceFile.getFilePath());
  if (ext === '.mjs' || ext === '.mts') return true;
  if (ext === '.cjs' || ext === '.cts') return false;
  if (ext === '.js') {
    const text = sourceFile.getFullText();
    return text.includes('import ') || text.includes('import.meta');
  }
  return true;
}

function lineIndent(stmt: VariableStatement): string {
  const text = stmt.getSourceFile().getFullText();
  const start = stmt.getStart();
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const indent = text.slice(lineStart, start);
  return /^[ \t]*$/.test(indent) ? indent : '';
}

function keywordOf(stmt: VariableStatement): string {
  const kind = stmt.getDeclarationList().getDeclarationKind();
  if (kind === VariableDeclarationKind.Let) return 'let';
  if (kind === VariableDeclarationKind.Var) return 'var';
  return 'const';
}

function isRequireCall(call: CallExpression): boolean {
  const expr = call.getExpression();
  if (Node.isIdentifier(expr) && expr.getText() === 'require') return true;
  return expr.getKind() === SyntaxKind.ImportKeyword;
}

function resolveSpecifier(fromFile: string, spec: string): string | undefined {
  if (!spec.startsWith('.')) return undefined;
  return lookup(path.resolve(path.dirname(fromFile), spec))?.getFilePath();
}

function pathJoinTarget(call: CallExpression, fromFile: string): string | undefined {
  const expr = call.getExpression();
  if (!Node.isPropertyAccessExpression(expr)) return undefined;
  if (expr.getName() !== 'join' && expr.getName() !== 'resolve') return undefined;
  if (expr.getExpression().getText() !== 'path') return undefined;
  const parts: string[] = [];
  for (const arg of call.getArguments()) {
    if (Node.isStringLiteral(arg)) {
      parts.push(arg.getLiteralValue());
      continue;
    }
    if (Node.isIdentifier(arg) && arg.getText() === '__dirname') {
      parts.push(path.dirname(fromFile));
      continue;
    }
    return undefined;
  }
  if (!parts.length) return undefined;
  return lookup(path.join(...parts))?.getFilePath();
}

function resolveRequired(call: CallExpression): string | undefined {
  const arg = call.getArguments()[0];
  if (!arg) return undefined;
  const fromFile = call.getSourceFile().getFilePath();
  if (Node.isStringLiteral(arg)) return resolveSpecifier(fromFile, arg.getLiteralValue());
  if (Node.isNoSubstitutionTemplateLiteral(arg)) return resolveSpecifier(fromFile, arg.getLiteralValue());
  if (Node.isCallExpression(arg)) return pathJoinTarget(arg, fromFile);
  return undefined;
}

function pureTarget(sourceFile: SourceFile): string | undefined {
  const statements = sourceFile.getStatements();
  if (!statements.length) return undefined;
  let target: string | undefined;
  for (const stmt of statements) {
    if (!Node.isExportDeclaration(stmt)) return undefined;
    const resolved = stmt.getModuleSpecifierSourceFile()?.getFilePath();
    if (!resolved || !isEngine(resolved)) return undefined;
    if (stmt.getNamedExports().some((spec) => spec.getAliasNode())) return undefined;
    if (!target) target = resolved;
    else if (target !== resolved) return undefined;
  }
  return target;
}

function movedNames(sourceFile: SourceFile): Map<string, string> {
  const moved = new Map<string, string>();
  for (const [name, decls] of sourceFile.getExportedDeclarations()) {
    const files = new Set(decls.map((decl) => decl.getSourceFile().getFilePath()));
    if (files.size !== 1) continue;
    const target = [...files][0];
    if (!target || target === sourceFile.getFilePath() || !isEngine(target)) continue;
    moved.set(name, target);
  }
  return moved;
}

function exportNameOf(element: BindingElement): string | undefined {
  const property = element.getPropertyNameNode();
  if (property) {
    if (Node.isIdentifier(property) || Node.isStringLiteral(property)) return property.getText().replace(/^['"]|['"]$/g, '');
    return undefined;
  }
  const name = element.getNameNode();
  if (Node.isIdentifier(name)) return name.getText();
  return undefined;
}

function localNameOf(element: BindingElement): string | undefined {
  const name = element.getNameNode();
  if (Node.isIdentifier(name)) return name.getText();
  return undefined;
}

function containerOf(node: Node): Node | undefined {
  let current = node.getParent();
  while (
    current &&
    (Node.isAsExpression(current) ||
      Node.isParenthesizedExpression(current) ||
      Node.isSatisfiesExpression(current) ||
      Node.isNonNullExpression(current))
  ) {
    current = current.getParent();
  }
  return current;
}

function isSkippableUse(ref: Identifier): boolean {
  const parent = ref.getParent();
  if (!parent) return false;
  if (parent.getKind() === SyntaxKind.TypeOfExpression) return true;
  if (!Node.isBinaryExpression(parent)) return false;
  if (parent.getLeft() !== ref && parent.getRight() !== ref) return false;
  const op = parent.getOperatorToken().getText();
  if (op !== '==' && op !== '===' && op !== '!=' && op !== '!==') return false;
  const other = parent.getLeft() === ref ? parent.getRight() : parent.getLeft();
  return other.getText() === 'null' || other.getText() === 'undefined';
}

function refKey(node: Node): string {
  return `${node.getSourceFile().getFilePath()}:${node.getStart()}`;
}

function refDemands(name: Identifier, seen: Set<string>): Demand {
  if (!seen.has(refKey(name))) seen.add(refKey(name));
  const uses: NameUse[] = [];
  for (const ref of name.findReferencesAsNodes()) {
    if (ref === name || !Node.isIdentifier(ref)) continue;
    const parent = ref.getParent();
    if (!parent) return { kind: 'opaque', detail: `${rel(ref.getSourceFile().getFilePath())}:${ref.getStartLineNumber()} missing parent` };
    if (Node.isVariableDeclaration(parent) && parent.getNameNode() === ref) continue;
    if (Node.isBinaryExpression(parent) && parent.getLeft() === ref && parent.getOperatorToken().getText() === '=') continue;
    if (Node.isPropertyAccessExpression(parent) && parent.getExpression() === ref) {
      const afterExpr = parent.getText().slice(parent.getExpression().getText().length);
      if (afterExpr.startsWith('?.')) {
        return { kind: 'opaque', detail: `${rel(ref.getSourceFile().getFilePath())}:${ref.getStartLineNumber()} optional property` };
      }
      uses.push({ exportName: parent.getName(), local: parent.getName(), kind: 'access', access: parent });
      continue;
    }
    if (Node.isElementAccessExpression(parent)) {
      return { kind: 'opaque', detail: `${rel(ref.getSourceFile().getFilePath())}:${ref.getStartLineNumber()} element access` };
    }
    const box = containerOf(ref);
    const initParent = box && Node.isVariableDeclaration(box) ? box : undefined;
    if (initParent && unwrapExpr(initParent.getInitializer()) === ref) {
      const bound = initParent.getNameNode();
      if (Node.isObjectBindingPattern(bound)) {
        const named = bindingUses(bound);
        if (named.kind !== 'names') return named;
        uses.push(...named.uses);
        continue;
      }
      if (Node.isIdentifier(bound)) {
        if (seen.has(refKey(bound))) return { kind: 'opaque', detail: `${rel(bound.getSourceFile().getFilePath())}:${bound.getStartLineNumber()} cycle` };
        const inner = refDemands(bound, seen);
        if (inner.kind !== 'names') return inner;
        uses.push(...inner.uses);
        continue;
      }
      return { kind: 'opaque', detail: `${rel(ref.getSourceFile().getFilePath())}:${ref.getStartLineNumber()} ${bound.getKindName()}` };
    }
    if (box && Node.isReturnStatement(box)) {
      const fn = box.getFirstAncestorByKind(SyntaxKind.FunctionDeclaration);
      const fnName = fn?.getNameNode();
      if (!fn || !fnName || !Node.isIdentifier(fnName)) {
        return { kind: 'opaque', detail: `${rel(ref.getSourceFile().getFilePath())}:${ref.getStartLineNumber()} return` };
      }
      if (seen.has(refKey(fnName))) return { kind: 'opaque', detail: `${rel(fn.getSourceFile().getFilePath())}:${fn.getStartLineNumber()} cycle` };
      seen.add(refKey(fnName));
      const returned = functionDemands(fn, seen);
      if (returned.kind !== 'names') return returned;
      uses.push(...returned.uses);
      continue;
    }
    if (isSkippableUse(ref)) continue;
    return {
      kind: 'opaque',
      detail: `${rel(ref.getSourceFile().getFilePath())}:${ref.getStartLineNumber()} ${parent.getKindName()}`,
    };
  }
  return { kind: 'names', uses };
}

function unwrapExpr(expr: Expression | undefined): Expression | undefined {
  let current = expr;
  while (
    current &&
    (Node.isAsExpression(current) ||
      Node.isParenthesizedExpression(current) ||
      Node.isSatisfiesExpression(current) ||
      Node.isNonNullExpression(current))
  ) {
    current = current.getExpression();
  }
  return current;
}

function bindingUses(pattern: ObjectBindingPattern): Demand {
  const uses: NameUse[] = [];
  for (const element of pattern.getElements()) {
    if (element.getDotDotDotToken()) {
      return { kind: 'opaque', detail: `${rel(element.getSourceFile().getFilePath())}:${element.getStartLineNumber()} rest` };
    }
    const exportName = exportNameOf(element);
    const local = localNameOf(element);
    if (!exportName || !local) {
      return { kind: 'opaque', detail: `${rel(element.getSourceFile().getFilePath())}:${element.getStartLineNumber()} binding` };
    }
    uses.push({ exportName, local, kind: 'binding', binding: element });
  }
  return { kind: 'names', uses };
}

function functionDemands(fn: import('ts-morph').FunctionDeclaration, seen: Set<string>): Demand {
  const name = fn.getNameNode();
  if (!name || !Node.isIdentifier(name)) return { kind: 'opaque', detail: 'anonymous function' };
  const uses: NameUse[] = [];
  for (const ref of name.findReferencesAsNodes()) {
    if (ref === name || !Node.isIdentifier(ref)) continue;
    const parent = ref.getParent();
    if (!parent || !Node.isCallExpression(parent) || parent.getExpression() !== ref || parent.getArguments().length !== 0) {
      return { kind: 'opaque', detail: `${rel(ref.getSourceFile().getFilePath())}:${ref.getStartLineNumber()} call` };
    }
    const box = containerOf(parent);
    if (box && Node.isVariableDeclaration(box) && unwrapExpr(box.getInitializer()) === parent) {
      const bound = box.getNameNode();
      if (Node.isObjectBindingPattern(bound)) {
        const named = bindingUses(bound);
        if (named.kind !== 'names') return named;
        uses.push(...named.uses);
        continue;
      }
      if (Node.isIdentifier(bound)) {
        const inner = refDemands(bound, seen);
        if (inner.kind !== 'names') return inner;
        uses.push(...inner.uses);
        continue;
      }
    }
    if (box && Node.isPropertyAccessExpression(box) && box.getExpression() === parent) {
      uses.push({ exportName: box.getName(), local: box.getName(), kind: 'access', access: box });
      continue;
    }
    return { kind: 'opaque', detail: `${rel(ref.getSourceFile().getFilePath())}:${ref.getStartLineNumber()} ${box?.getKindName() ?? 'call result'}` };
  }
  return { kind: 'names', uses };
}

function demandOfRequire(call: CallExpression): Demand {
  const parent = call.getParent();
  if (!parent) {
    return { kind: 'opaque', detail: `${rel(call.getSourceFile().getFilePath())}:${call.getStartLineNumber()} require parent none` };
  }
  if (Node.isVariableDeclaration(parent) && unwrapExpr(parent.getInitializer()) === call) {
    const bound = parent.getNameNode();
    if (Node.isObjectBindingPattern(bound)) return bindingUses(bound);
    if (Node.isIdentifier(bound)) return refDemands(bound, new Set([refKey(bound)]));
    return { kind: 'opaque', detail: `${rel(call.getSourceFile().getFilePath())}:${call.getStartLineNumber()} ${bound.getKindName()}` };
  }
  if (Node.isBinaryExpression(parent) && parent.getOperatorToken().getText() === '=' && unwrapExpr(parent.getRight()) === call) {
    const left = parent.getLeft();
    if (Node.isIdentifier(left)) return refDemands(left, new Set([refKey(left)]));
    return { kind: 'opaque', detail: `${rel(call.getSourceFile().getFilePath())}:${call.getStartLineNumber()} assignment` };
  }
  return { kind: 'opaque', detail: `${rel(call.getSourceFile().getFilePath())}:${call.getStartLineNumber()} require parent ${parent.getKindName()}` };
}

type Spec = { name: string; alias?: string; typeOnly: boolean };

function addOne(imp: ImportDeclaration, spec: Spec): void {
  const alias = spec.alias ?? '';
  const already = imp.getNamedImports().some((named) => named.getName() === spec.name && (named.getAliasNode()?.getText() ?? '') === alias);
  if (already) return;
  const typeOnly = !imp.isTypeOnly() && spec.typeOnly;
  imp.addNamedImport({
    name: spec.name,
    ...(spec.alias ? { alias: spec.alias } : {}),
    ...(typeOnly ? { isTypeOnly: true } : {}),
  });
}

function ensureNamed(sourceFile: SourceFile, spec: string, specs: Spec[]): void {
  const allType = specs.every((item) => item.typeOnly);
  let valueImport = sourceFile.getImportDeclarations().find((imp) => imp.getModuleSpecifierValue() === spec && !imp.isTypeOnly());
  const typeImport = sourceFile.getImportDeclarations().find((imp) => imp.getModuleSpecifierValue() === spec && imp.isTypeOnly());
  if (!valueImport && allType) {
    if (typeImport) {
      for (const item of specs) addOne(typeImport, { name: item.name, ...(item.alias ? { alias: item.alias } : {}), typeOnly: false });
      return;
    }
    sourceFile.addImportDeclaration({
      isTypeOnly: true,
      moduleSpecifier: spec,
      namedImports: specs.map((item) => ({ name: item.name, ...(item.alias ? { alias: item.alias } : {}) })),
    });
    return;
  }
  if (!valueImport && typeImport) {
    typeImport.setIsTypeOnly(false);
    for (const named of typeImport.getNamedImports()) named.setIsTypeOnly(true);
    valueImport = typeImport;
  }
  if (!valueImport) {
    sourceFile.addImportDeclaration({
      moduleSpecifier: spec,
      namedImports: specs.map((item) => ({
        name: item.name,
        ...(item.alias ? { alias: item.alias } : {}),
        ...(item.typeOnly ? { isTypeOnly: true } : {}),
      })),
    });
    return;
  }
  for (const item of specs) addOne(valueImport, item);
}

function retargetImport(imp: ImportDeclaration, spec: string): void {
  if (imp.getModuleSpecifierValue() === spec) return;
  const sourceFile = imp.getSourceFile();
  const other = sourceFile
    .getImportDeclarations()
    .find((candidate) => candidate !== imp && candidate.getModuleSpecifierValue() === spec && candidate.isTypeOnly() === imp.isTypeOnly());
  if (!other) {
    imp.setModuleSpecifier(spec);
    return;
  }
  for (const named of imp.getNamedImports()) {
    const alias = named.getAliasNode()?.getText();
    addOne(other, { name: named.getName(), ...(alias ? { alias } : {}), typeOnly: named.isTypeOnly() || imp.isTypeOnly() });
  }
  imp.remove();
}

function splitImport(imp: ImportDeclaration, moved: Map<string, string>): void {
  if (imp.getNamespaceImport() || imp.getDefaultImport()) return;
  const named = imp.getNamedImports();
  const groups = new Map<string, Spec[]>();
  let stay = 0;
  for (const spec of named) {
    const target = moved.get(spec.getName());
    if (!target) {
      stay += 1;
      continue;
    }
    const alias = spec.getAliasNode()?.getText();
    const list = groups.get(target) ?? [];
    list.push({ name: spec.getName(), ...(alias ? { alias } : {}), typeOnly: spec.isTypeOnly() || imp.isTypeOnly() });
    groups.set(target, list);
  }
  if (!groups.size) return;
  const sourceFile = imp.getSourceFile();
  const like = imp.getModuleSpecifierValue();
  if (stay === 0 && groups.size === 1) {
    const target = [...groups.keys()][0];
    if (!target) return;
    retargetImport(imp, specifierTo(sourceFile.getFilePath(), target, like));
    return;
  }
  for (const [target, specs] of groups) {
    ensureNamed(sourceFile, specifierTo(sourceFile.getFilePath(), target, like), specs);
  }
  for (const spec of [...named].reverse()) {
    if (moved.has(spec.getName())) spec.remove();
  }
  if (!imp.wasForgotten() && !imp.getNamedImports().length && !imp.getDefaultImport() && !imp.getNamespaceImport()) imp.remove();
}

function rewriteModuleSpecifiers(sourceFile: SourceFile, pures: Map<string, string>, movedMaps: MovedMap): void {
  for (const imp of [...sourceFile.getImportDeclarations()]) {
    const resolved = imp.getModuleSpecifierSourceFile()?.getFilePath();
    if (!resolved) continue;
    const pure = pures.get(resolved);
    if (pure) {
      retargetImport(imp, specifierTo(sourceFile.getFilePath(), pure, imp.getModuleSpecifierValue()));
      continue;
    }
    const moved = movedMaps.get(resolved);
    if (moved) splitImport(imp, moved);
  }
  for (const exp of [...sourceFile.getExportDeclarations()]) rewriteExport(exp, pures, movedMaps);
}

function rewriteExport(exp: ExportDeclaration, pures: Map<string, string>, movedMaps: MovedMap): void {
  const resolved = exp.getModuleSpecifierSourceFile()?.getFilePath();
  const like = exp.getModuleSpecifierValue();
  if (!resolved || !like) return;
  const pure = pures.get(resolved);
  if (pure) {
    const spec = specifierTo(exp.getSourceFile().getFilePath(), pure, like);
    if (spec !== like) exp.setModuleSpecifier(spec);
    return;
  }
  const moved = movedMaps.get(resolved);
  if (!moved || !exp.getNamedExports().length) return;
  const sourceFile = exp.getSourceFile();
  const groups = new Map<string, Spec[]>();
  let stay = 0;
  for (const spec of exp.getNamedExports()) {
    const exported = spec.getAliasNode()?.getText() ?? spec.getName();
    const target = moved.get(exported);
    if (!target) {
      stay += 1;
      continue;
    }
    const list = groups.get(target) ?? [];
    list.push({ name: spec.getName(), ...(spec.getAliasNode() ? { alias: exported } : {}), typeOnly: spec.isTypeOnly() || exp.isTypeOnly() });
    groups.set(target, list);
  }
  if (!groups.size) return;
  if (stay === 0 && groups.size === 1) {
    const target = [...groups.keys()][0];
    if (target) exp.setModuleSpecifier(specifierTo(sourceFile.getFilePath(), target, like));
    return;
  }
  const indent = lineIndentOfNode(exp);
  const lines: string[] = [];
  for (const [target, specs] of groups) {
    const spec = specifierTo(sourceFile.getFilePath(), target, like);
    const typeOnly = specs.every((item) => item.typeOnly);
    const names = specs
      .map((item) => {
        const alias = item.alias && item.alias !== item.name ? `${item.name} as ${item.alias}` : item.name;
        return !typeOnly && item.typeOnly ? `type ${alias}` : alias;
      })
      .join(', ');
    lines.push(`${typeOnly ? 'export type' : 'export'} { ${names} } from '${spec}';`);
  }
  for (const spec of [...exp.getNamedExports()].reverse()) {
    const exported = spec.getAliasNode()?.getText() ?? spec.getName();
    if (moved.has(exported)) spec.remove();
  }
  if (!exp.wasForgotten() && !exp.getNamedExports().length) exp.remove();
  if (lines.length) sourceFile.insertStatements(exp.wasForgotten() ? sourceFile.getStatements().length : exp.getChildIndex(), lines.join('\n' + indent));
}

function lineIndentOfNode(node: Node): string {
  const text = node.getSourceFile().getFullText();
  const start = node.getStart();
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const indent = text.slice(lineStart, start);
  return /^[ \t]*$/.test(indent) ? indent : '';
}

function formatBind(exportName: string, local: string): string {
  return local === exportName ? exportName : `${exportName}: ${local}`;
}

function peelDeclaration(decl: VariableDeclaration, uses: NameUse[], moved: Map<string, string>): void {
  const relevant = uses.filter((use) => use.kind === 'binding' && use.binding && moved.has(use.exportName));
  if (!relevant.length) return;
  const stmt = decl.getVariableStatement();
  if (!stmt || stmt.getDeclarations().length !== 1) return;
  const pattern = decl.getNameNode();
  if (!Node.isObjectBindingPattern(pattern)) return;
  const staying = pattern.getElements().filter((element) => !relevant.some((use) => use.binding === element));
  const sourceFile = decl.getSourceFile();
  const indent = lineIndent(stmt);
  const init = decl.getInitializer()?.getText() ?? '';
  const word = keywordOf(stmt);
  const top = stmt.getParent() === sourceFile;
  const esm = top && usesEsm(sourceFile);
  const groups = new Map<string, NameUse[]>();
  for (const use of relevant) {
    const target = moved.get(use.exportName);
    if (!target) continue;
    const list = groups.get(target) ?? [];
    list.push(use);
    groups.set(target, list);
  }
  if (esm) {
    for (const [target, items] of groups) {
      ensureNamed(
        sourceFile,
        specifierTo(sourceFile.getFilePath(), target, '.ts'),
        items.map((item) => ({ name: item.exportName, ...(item.local !== item.exportName ? { alias: item.local } : {}), typeOnly: false })),
      );
    }
  }
  const stayBinds = staying
    .map((element) => {
      const exportName = exportNameOf(element);
      const local = localNameOf(element);
      if (!exportName || !local) return element.getText();
      return formatBind(exportName, local);
    })
    .join(', ');
  const stayLine = staying.length ? `${word} { ${stayBinds} } = ${init};` : '';
  const requireLines = esm
    ? []
    : [...groups].map(([target, items]) => {
        const spec = specifierTo(sourceFile.getFilePath(), target, '.ts');
        const binds = items.map((item) => formatBind(item.exportName, item.local)).join(', ');
        return `${word} { ${binds} } = require('${spec}');`;
      });
  const text = [...requireLines, stayLine].filter((line) => line !== '').join('\n' + indent);
  if (text) stmt.replaceWithText(text);
  else stmt.remove();
}

function replaceAccesses(uses: NameUse[], moved: Map<string, string>): VariableDeclaration[] {
  const decls: VariableDeclaration[] = [];
  const sourceFiles = new Set<SourceFile>();
  for (const use of uses) {
    if (use.kind !== 'access' || !use.access || !moved.has(use.exportName)) continue;
    const expr = use.access.getExpression();
    if (Node.isIdentifier(expr)) {
      const decl = expr.getSymbol()?.getDeclarations().find((node): node is VariableDeclaration => Node.isVariableDeclaration(node));
      if (decl && !decls.includes(decl)) decls.push(decl);
    }
    sourceFiles.add(use.access.getSourceFile());
  }
  for (const sourceFile of sourceFiles) {
    const specs = new Map<string, Spec[]>();
    for (const use of uses) {
      if (use.kind !== 'access' || !use.access || use.access.getSourceFile() !== sourceFile || !moved.has(use.exportName)) continue;
      if (!usesEsm(sourceFile)) continue;
      const target = moved.get(use.exportName);
      if (!target) continue;
      const list = specs.get(target) ?? [];
      if (!list.some((item) => item.name === use.exportName)) list.push({ name: use.exportName, typeOnly: false });
      specs.set(target, list);
    }
    for (const [target, items] of specs) ensureNamed(sourceFile, specifierTo(sourceFile.getFilePath(), target, '.ts'), items);
  }
  for (const use of [...uses].reverse()) {
    if (use.kind !== 'access' || !use.access || use.access.wasForgotten() || !moved.has(use.exportName)) continue;
    if (!usesEsm(use.access.getSourceFile())) continue;
    use.access.replaceWithText(use.local);
  }
  return decls;
}

function retargetPureRequires(sourceFile: SourceFile, pures: Map<string, string>): void {
  for (const call of [...sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)].reverse()) {
    if (call.wasForgotten() || !isRequireCall(call)) continue;
    const resolved = resolveRequired(call);
    if (!resolved) continue;
    const target = pures.get(resolved);
    if (!target) continue;
    const arg = call.getArguments()[0];
    if (!arg) continue;
    const like = Node.isStringLiteral(arg) ? arg.getLiteralValue() : '.ts';
    const spec = specifierTo(sourceFile.getFilePath(), target, like);
    if (Node.isStringLiteral(arg)) {
      if (arg.getLiteralValue() !== spec) arg.setLiteralValue(spec);
      continue;
    }
    arg.replaceWithText(`'${spec}'`);
  }
}

function rewriteMixedRequires(sourceFile: SourceFile, movedMaps: MovedMap, opaque: string[]): void {
  const calls = [...sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)].reverse();
  for (const call of calls) {
    if (call.wasForgotten() || !isRequireCall(call)) continue;
    const resolved = resolveRequired(call);
    if (!resolved) continue;
    const moved = movedMaps.get(resolved);
    if (!moved) continue;
    const demand = demandOfRequire(call);
    if (demand.kind === 'opaque') {
      opaque.push(`${rel(resolved)} ${demand.detail}`);
      continue;
    }
    const movedUses = demand.uses.filter((use) => moved.has(use.exportName));
    if (!movedUses.length) continue;
    const byDecl = new Map<VariableDeclaration, NameUse[]>();
    for (const use of movedUses) {
      if (use.kind !== 'binding' || !use.binding) continue;
      const decl = use.binding.getFirstAncestorByKind(SyntaxKind.VariableDeclaration);
      if (!decl) continue;
      const list = byDecl.get(decl) ?? [];
      list.push(use);
      byDecl.set(decl, list);
    }
    for (const [decl, uses] of byDecl) {
      if (!decl.wasForgotten()) peelDeclaration(decl, uses, moved);
    }
    const decls = replaceAccesses(movedUses, moved);
    for (const decl of decls) {
      if (decl.wasForgotten()) continue;
      const name = decl.getNameNode();
      if (!Node.isIdentifier(name)) continue;
      const left = name.findReferencesAsNodes().filter((ref) => ref !== name);
      if (!left.length) decl.getVariableStatement()?.remove();
    }
    if (!usesEsm(sourceFile)) insertCjsAccessRequires(sourceFile, movedUses, moved);
  }
}

function insertCjsAccessRequires(sourceFile: SourceFile, uses: NameUse[], moved: Map<string, string>): void {
  const groups = new Map<string, string[]>();
  for (const use of uses) {
    if (use.kind !== 'access' || !moved.has(use.exportName)) continue;
    const target = moved.get(use.exportName);
    if (!target) continue;
    const list = groups.get(target) ?? [];
    if (!list.includes(use.exportName)) list.push(use.exportName);
    groups.set(target, list);
  }
  if (!groups.size) return;
  const lines = [...groups].map(([target, names]) => {
    const spec = specifierTo(sourceFile.getFilePath(), target, '.ts');
    return `const { ${names.join(', ')} } = require('${spec}');`;
  });
  sourceFile.insertStatements(0, lines.join('\n'));
  for (const use of uses) {
    if (use.kind === 'access' && use.access && !use.access.wasForgotten() && moved.has(use.exportName)) {
      use.access.replaceWithText(use.local);
    }
  }
}

function loadsShim(init: Expression | undefined, sourceFile: SourceFile, shimPaths: Set<string>): boolean {
  if (!init || !Node.isCallExpression(init)) return false;
  if (isRequireCall(init)) {
    const resolved = resolveRequired(init);
    return resolved !== undefined && shimPaths.has(resolved);
  }
  const callee = init.getExpression();
  if (!Node.isIdentifier(callee)) return false;
  const fn = sourceFile.getFunctions().find((item) => item.getName() === callee.getText());
  const body = fn?.getBody();
  if (!body) return false;
  return body.getDescendantsOfKind(SyntaxKind.CallExpression).some((call) => {
    if (!isRequireCall(call)) return false;
    const resolved = resolveRequired(call);
    return resolved !== undefined && shimPaths.has(resolved);
  });
}

function dropUnreferencedTypes(sourceFile: SourceFile): void {
  for (let pass = 0; pass < 4; pass += 1) {
    let removed = false;
    for (const alias of [...sourceFile.getTypeAliases()].reverse()) {
      if (alias.isExported() || alias.wasForgotten()) continue;
      const name = alias.getNameNode();
      const refs = name.findReferencesAsNodes().filter((ref) => ref !== name);
      if (refs.length) continue;
      alias.remove();
      removed = true;
    }
    if (!removed) return;
  }
}

function removeDeadLoaders(sourceFile: SourceFile, shimPaths: Set<string>): void {
  for (const stmt of [...sourceFile.getVariableStatements()].reverse()) {
    if (stmt.wasForgotten() || stmt.getDeclarations().length !== 1) continue;
    const decl = stmt.getDeclarations()[0];
    if (!decl) continue;
    const name = decl.getNameNode();
    if (!Node.isIdentifier(name) || !loadsShim(unwrapExpr(decl.getInitializer()), sourceFile, shimPaths)) continue;
    const refs = name.findReferencesAsNodes().filter((ref) => ref !== name);
    if (!refs.length) stmt.remove();
  }
  let removedFunction = false;
  for (const fn of [...sourceFile.getFunctions()].reverse()) {
    if (fn.isExported() || fn.wasForgotten()) continue;
    const name = fn.getNameNode();
    if (!name) continue;
    const body = fn.getBody();
    if (!body) continue;
    const requiresShim = body.getDescendantsOfKind(SyntaxKind.CallExpression).some((call) => {
      if (!isRequireCall(call)) return false;
      const resolved = resolveRequired(call);
      return resolved !== undefined && shimPaths.has(resolved);
    });
    if (!requiresShim) continue;
    const refs = name.findReferencesAsNodes().filter((ref) => ref !== name);
    if (!refs.length) {
      fn.remove();
      removedFunction = true;
    }
  }
  if (removedFunction) dropUnreferencedTypes(sourceFile);
  for (const stmt of [...sourceFile.getVariableStatements()]) {
    if (stmt.wasForgotten() || stmt.getDeclarations().length !== 1) continue;
    const decl = stmt.getDeclarations()[0];
    if (!decl || decl.getName() !== 'require') continue;
    const init = decl.getInitializer()?.getText() ?? '';
    if (!init.includes('createRequire')) continue;
    const name = decl.getNameNode();
    if (!Node.isIdentifier(name)) continue;
    const refs = name.findReferencesAsNodes().filter((ref) => ref !== name);
    if (!refs.length) stmt.remove();
  }
  for (const imp of [...sourceFile.getImportDeclarations()]) {
    let removedSpecifier = false;
    for (const named of [...imp.getNamedImports()].reverse()) {
      if (named.getName() !== 'createRequire') continue;
      if (sourceFile.getFullText().includes('createRequire(')) continue;
      named.remove();
      removedSpecifier = true;
    }
    if (
      removedSpecifier &&
      !imp.wasForgotten() &&
      !imp.getNamedImports().length &&
      !imp.getDefaultImport() &&
      !imp.getNamespaceImport()
    ) {
      imp.remove();
    }
  }
}

function dropUnusedMovedImports(sourceFile: SourceFile, moved: Map<string, string>): void {
  for (const imp of [...sourceFile.getImportDeclarations()]) {
    let removedSpecifier = false;
    for (const named of [...imp.getNamedImports()].reverse()) {
      if (!moved.has(named.getName())) continue;
      const node = named.getAliasNode() ?? named.getNameNode();
      const refs = node.findReferencesAsNodes().filter((ref) => ref !== node && ref.getSourceFile() === sourceFile);
      if (refs.length) continue;
      named.remove();
      removedSpecifier = true;
    }
    if (
      removedSpecifier &&
      !imp.wasForgotten() &&
      !imp.getNamedImports().length &&
      !imp.getDefaultImport() &&
      !imp.getNamespaceImport()
    ) {
      imp.remove();
    }
  }
}

function emptyShim(sourceFile: SourceFile): boolean {
  return sourceFile.getStatements().every((stmt) => Node.isImportDeclaration(stmt));
}

function freshIdent(text: string, base: string): string {
  if (!new RegExp(`\\b${base}\\b`).test(text)) return base;
  const head = base[0];
  if (!head) return `moved${base}`;
  return `moved${head.toUpperCase()}${base.slice(1)}`;
}

function rewriteGenerated(sourceFile: SourceFile, movedMaps: MovedMap, pures: Map<string, string>): void {
  const original = sourceFile.getFullText();
  if (!original.includes('MODULE_EXT') || !original.includes('JSON.stringify')) return;
  const declarations = new Map<string, string>();
  const declRe =
    /const (\w+) = path\s*\.join\(\s*__dirname\s*,\s*`([^`]*?)\$\{MODULE_EXT\}`\s*\)\s*\.replace\(\s*`app\.asar\$\{path\.sep\}`\s*,\s*`app\.asar\.unpacked\$\{path\.sep\}`\s*\)\s*;/g;
  for (const match of original.matchAll(declRe)) {
    const varName = match[1];
    const spec = match[2];
    if (!varName || spec === undefined) continue;
    const resolved = lookup(path.resolve(path.dirname(sourceFile.getFilePath()), `${spec}.ts`))?.getFilePath();
    if (resolved) declarations.set(varName, resolved);
  }
  if (!declarations.size) return;
  let next = original;
  const added = new Map<string, string>();
  const requireRe = /const \{([^}]+)\} = require\(\$\{JSON\.stringify\(([\s\S]*?)\)\}\);/g;
  next = next.replace(requireRe, (full, namesText: string, rawVar: string) => {
    const varName = rawVar.trim();
    const resolved = declarations.get(varName);
    if (!resolved) return full;
    const moved = movedMaps.get(resolved);
    const pure = pures.get(resolved);
    if (!moved && !pure) return full;
    const names = namesText.split(',').map((part) => part.trim()).filter((part) => part !== '');
    if (pure) {
      if (names.every((name) => true)) {
        const base = path.basename(pure, '.ts');
        const ident = freshIdent(next, `${base}Path`);
        added.set(pure, ident);
        const inner = rawVar.replace(varName, ident);
        return `const { ${names.join(', ')} } = require(\${JSON.stringify(${inner})});`;
      }
    }
    if (!moved) return full;
    const local: string[] = [];
    const groups = new Map<string, string[]>();
    for (const name of names) {
      const target = moved.get(name);
      if (!target) {
        local.push(name);
        continue;
      }
      const list = groups.get(target) ?? [];
      list.push(name);
      groups.set(target, list);
    }
    if (!groups.size) return full;
    const chunks: string[] = [];
    if (local.length) chunks.push(`const { ${local.join(', ')} } = require(\${JSON.stringify(${rawVar})});`);
    for (const [target, group] of groups) {
      const base = path.basename(target, '.ts');
      const ident = freshIdent(next, `${base}Path`);
      added.set(target, ident);
      const inner = rawVar.replace(varName, ident);
      chunks.push(`const { ${group.join(', ')} } = require(\${JSON.stringify(${inner})});`);
    }
    return chunks.join('\n');
  });
  if (!added.size || next === original) return;
  const anchor = declRe.exec(original);
  declRe.lastIndex = 0;
  const first = [...original.matchAll(declRe)][0];
  if (!first || anchor === null && !first) return;
  const hit = [...original.matchAll(declRe)].find((match) => {
    const varName = match[1];
    const resolved = varName ? declarations.get(varName) : undefined;
    return resolved !== undefined && (movedMaps.has(resolved) || pures.has(resolved));
  });
  if (!hit || hit.index === undefined) return;
  const insertAt = hit.index + hit[0].length;
  const consts = [...added].map(([target, ident]) => {
    const spec = specifierTo(sourceFile.getFilePath(), target, '.ts').replace(/\.ts$/, '');
    return `\n    const ${ident} = path\n      .join(__dirname, \`${spec}\${MODULE_EXT}\`)\n      .replace(\`app.asar\${path.sep}\`, \`app.asar.unpacked\${path.sep}\`);`;
  });
  next = next.slice(0, insertAt) + consts.join('') + next.slice(insertAt);
  if (next !== original) sourceFile.replaceWithText(next);
}

function touches(sourceFile: SourceFile): boolean {
  const text = sourceFile.getFullText();
  return (
    text.includes('astroParser') ||
    text.includes('htmlText') ||
    text.includes('markdownParser') ||
    text.includes('cssVars') ||
    text.includes('formats/') ||
    text.includes('MODULE_EXT')
  );
}

const pures = new Map<string, string>();
const movedMaps: MovedMap = new Map();
for (const sourceFile of project.getSourceFiles()) {
  if (!rel(sourceFile.getFilePath()).startsWith('electron-main/')) continue;
  if (!sourceFile.getFullText().includes('engine/')) continue;
  const pure = pureTarget(sourceFile);
  if (pure) {
    pures.set(sourceFile.getFilePath(), pure);
    continue;
  }
  const moved = movedNames(sourceFile);
  if (moved.size) movedMaps.set(sourceFile.getFilePath(), moved);
}

console.log('shims:');
for (const [shim, target] of pures) console.log(`  pure ${rel(shim)} -> ${rel(target)}`);
for (const [shim, moved] of movedMaps) {
  console.log(`  mixed ${rel(shim)}`);
  for (const [name, target] of moved) console.log(`    ${name} -> ${rel(target)}`);
}

const opaque: string[] = [];
const shimPaths = new Set<string>([...pures.keys(), ...movedMaps.keys()]);
const files = project.getSourceFiles().filter((sourceFile) => touches(sourceFile));

for (const sourceFile of files) rewriteGenerated(sourceFile, movedMaps, pures);
for (const sourceFile of files) {
  if (shimPaths.has(sourceFile.getFilePath())) continue;
  rewriteModuleSpecifiers(sourceFile, pures, movedMaps);
  retargetPureRequires(sourceFile, pures);
  rewriteMixedRequires(sourceFile, movedMaps, opaque);
  removeDeadLoaders(sourceFile, shimPaths);
}

if (opaque.length) {
  for (const line of opaque) console.error(`opaque ${line}`);
  console.error(`engine import rewrite: ${opaque.length} opaque callers, no files written`);
  process.exit(1);
}

const deleted: string[] = [];
for (const shim of pures.keys()) {
  const sourceFile = project.getSourceFile(shim);
  if (!sourceFile) continue;
  deleted.push(rel(shim));
  sourceFile.delete();
}
for (const [shim, moved] of movedMaps) {
  const sourceFile = project.getSourceFile(shim);
  if (!sourceFile) continue;
  for (const exp of [...sourceFile.getExportDeclarations()]) {
    const named = exp.getNamedExports();
    if (!named.length) {
      const target = exp.getModuleSpecifierSourceFile()?.getFilePath();
      if (target && isEngine(target)) exp.remove();
      continue;
    }
    for (const spec of [...named].reverse()) {
      const exported = spec.getAliasNode()?.getText() ?? spec.getName();
      if (moved.has(exported)) spec.remove();
    }
    if (!exp.wasForgotten() && !exp.getNamedExports().length) exp.remove();
  }
  dropUnusedMovedImports(sourceFile, moved);
  if (emptyShim(sourceFile)) {
    deleted.push(rel(shim));
    sourceFile.delete();
  }
}

project.saveSync();
console.log(`engine import rewrite: deleted ${deleted.length ? deleted.join(', ') : 'none'}`);
