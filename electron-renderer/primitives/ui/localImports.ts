export type LocalImportSpan = { path: string; from: number; to: number };

type ParseLocalImports = (source: string) => LocalImportSpan[];

let parseLocalImportsImpl: ParseLocalImports | null = null;

export function registerLocalImportParser(parse: ParseLocalImports): void {
  parseLocalImportsImpl = parse;
}

export function parseLocalImports(source: string): LocalImportSpan[] {
  if (!parseLocalImportsImpl) {
    throw new Error('registerLocalImportParser was not called');
  }
  return parseLocalImportsImpl(source);
}
