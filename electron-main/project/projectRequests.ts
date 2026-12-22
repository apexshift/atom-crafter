import type {
  CmsCreateRequest,
  CmsRelRequest,
  CmsSetMetaRequest,
  CmsWriteRequest,
  ComponentCreateFields,
  ComponentUsageRequest,
  CssLayersWriteRequest,
  ProjectCloneGithubRequest,
  ProjectCreateAstroRequest,
  ProjectCreateAtomDesignSystemRequest,
  ProjectCreateStarterRequest,
  ProjectClassesUsedElsewhereRequest,
  ProjectResolveImportRequest,
  ProjectScaffoldRequest,
  SrcReadSymbolRequest,
  SrcRelRequest,
  SrcRenameRequest,
  SrcResolveRequest,
  SrcWriteTextRequest,
} from '../../shared/ipcContracts.ts';
import { CSS_LAYERS_DECLINED, CSS_LAYERS_VERSION } from '../../shared/cascadeLayers.ts';
import type { PageImport } from '../../shared/domain/pageModel.ts';
import type { Node } from '../../shared/domain/pageNode.ts';
import { fields, isFields, list, text, type Fields } from '../ipcParse.ts';

function looseFields(raw: unknown): Fields {
  return isFields(raw) ? raw : {};
}

function flag(f: Fields, key: string, fallback: boolean): boolean {
  const value = f[key];
  return value === undefined ? fallback : Boolean(value);
}

export function parseNoPayload(): undefined {
  return undefined;
}

export function parseCreateAstro(raw: unknown): ProjectCreateAstroRequest {
  const f = fields(raw);
  const template = f['template'];
  return {
    dir: text(f['dir'], 'dir'),
    template: typeof template === 'string' ? template : 'basics',
    install: flag(f, 'install', true),
    git: flag(f, 'git', true),
    ai: flag(f, 'ai', false),
  };
}

export function parseCreateStarter(raw: unknown): ProjectCreateStarterRequest {
  const f = fields(raw);
  const starter = f['starter'];
  return {
    parentPath: text(f['parentPath'], 'parentPath'),
    name: text(f['name'], 'name'),
    ...(typeof starter === 'string' ? { starter } : {}),
  };
}

export function parseCloneGithub(raw: unknown): ProjectCloneGithubRequest {
  const f = fields(raw);
  return { parentPath: text(f['parentPath'], 'parentPath'), repo: text(f['repo'], 'repo') };
}

export function parseCreateAtomDesignSystem(raw: unknown): ProjectCreateAtomDesignSystemRequest {
  const f = fields(raw);
  return {
    parentPath: text(f['parentPath'], 'parentPath'),
    name: text(f['name'], 'name'),
    settings: f['settings'],
    css: text(f['css'], 'css'),
  };
}

export function parseScaffold(raw: unknown): ProjectScaffoldRequest {
  const f = fields(raw);
  return { dir: text(f['dir'], 'dir'), name: text(f['name'], 'name') };
}

export function parseResolveImport(raw: unknown): ProjectResolveImportRequest {
  const f = looseFields(raw);
  return { fromFile: String(f['fromFile'] ?? ''), spec: String(f['spec'] ?? '') };
}

export function parseCmsRel(raw: unknown): CmsRelRequest {
  return { rel: String(looseFields(raw)['rel'] || '') };
}

export function parseCmsWrite(raw: unknown): CmsWriteRequest {
  const f = looseFields(raw);
  return { rel: String(f['rel'] || ''), data: f['data'] };
}

export function parseCmsCreate(raw: unknown): CmsCreateRequest {
  return { name: String(looseFields(raw)['name']) };
}

export function parseCmsSetMeta(raw: unknown): CmsSetMetaRequest {
  const f = fields(raw);
  return { rel: text(f['rel'], 'rel'), fields: f['fields'] };
}

export function parseComponentCreate(raw: unknown): ComponentCreateFields {
  const f = fields(raw);
  const nodes = f['nodes'];
  const imports = f['imports'];
  const props = f['props'];
  const blank = f['blank'];
  const folder = f['folder'];
  return {
    pagePath: text(f['pagePath'], 'pagePath'),
    name: text(f['name'], 'name'),
    ...(Array.isArray(nodes) ? { nodes: nodes as Node[] } : {}),
    ...(Array.isArray(imports) ? { imports: imports as PageImport[] } : {}),
    ...(Array.isArray(props) ? { props: props.filter((p): p is string => typeof p === 'string') } : {}),
    ...(typeof blank === 'boolean' ? { blank } : {}),
    ...(typeof folder === 'string' ? { folder } : {}),
  };
}

export function parseComponentUsage(raw: unknown): ComponentUsageRequest {
  const f = fields(raw);
  const exclude = f['exclude'];
  return {
    name: text(f['name'], 'name'),
    ...(typeof exclude === 'string' || exclude === null ? { exclude } : {}),
  };
}

export function parseSrcResolve(raw: unknown): SrcResolveRequest {
  const f = looseFields(raw);
  const fromFile = f['fromFile'];
  return { fromFile: typeof fromFile === 'string' ? fromFile : '', spec: String(f['spec'] || '') };
}

export function parseSrcReadSymbol(raw: unknown): SrcReadSymbolRequest {
  return { ...parseSrcResolve(raw), name: String(looseFields(raw)['name'] || '') };
}

export function parseSrcRel(raw: unknown): SrcRelRequest {
  return { rel: text(fields(raw)['rel'], 'rel') };
}

export function parseSrcWriteText(raw: unknown): SrcWriteTextRequest {
  const f = fields(raw);
  return { rel: text(f['rel'], 'rel'), text: text(f['text'], 'text') };
}

export function parseSrcRename(raw: unknown): SrcRenameRequest {
  const f = fields(raw);
  return { fromRel: text(f['fromRel'], 'fromRel'), toRel: text(f['toRel'], 'toRel') };
}

export function parseClassesUsedElsewhere(raw: unknown): ProjectClassesUsedElsewhereRequest {
  const f = fields(raw);
  return { names: list(text)(f['names'], 'names'), except: text(f['except'], 'except') };
}

export function parseCssLayersWrite(raw: unknown): CssLayersWriteRequest {
  const f = fields(raw);
  const value = f['cssLayers'];
  if (value === null) return { cssLayers: null };
  if (value === CSS_LAYERS_VERSION || value === CSS_LAYERS_DECLINED) return { cssLayers: value };
  throw new Error('cssLayers must be 1, declined, or null');
}
