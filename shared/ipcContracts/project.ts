import type { PageImport } from '../domain/pageModel.ts';
import type { Node } from '../domain/pageNode.ts';
import type { CssLayersMarker } from '../cascadeLayers.ts';
import type { LayerUpgradeInventory } from '../layerUpgrade.ts';

export type ProjectOkResult = { ok: true };

export type ProjectCreateAstroRequest = {
  dir: string;
  template: string;
  install: boolean;
  git: boolean;
  ai: boolean;
};

export type ProjectCreateAstroResult = { ok: true; installed: boolean };

export type ProjectCreateStarterRequest = {
  starter?: string;
  parentPath: string;
  name: string;
};

export type ProjectCreateStarterResult = { ok: true; projectPath: string };

export type ProjectCreateAtomDesignSystemRequest = {
  parentPath: string;
  name: string;
  settings: unknown;
  css: string;
};

export type ProjectCreateAtomDesignSystemResult = { projectPath: string };

export type GithubRepo = { nameWithOwner: string };

export type GithubRepoListResult =
  | { ok: true; repos: GithubRepo[] }
  | { ok: false; message: string };

export type ProjectCloneGithubRequest = {
  parentPath: string;
  repo: string;
};

export type ProjectCloneGithubResult = { projectPath: string };

export type ProjectScaffoldRequest = { dir: string; name: string };

export type ProjectScanPage = { path: string; name: string; route: string };

export type ProjectScanComponent = {
  path: string;
  name: string;
  folder: string;
  isLayout?: boolean;
  instances?: number;
  schema: unknown[];
  extendsTag: string | null;
  slots: string[];
  slotText: boolean;
  renderTag: unknown;
  hasRest: boolean;
  acceptsClass: boolean;
};

export type ProjectScanResult = {
  pages: ProjectScanPage[];
  layouts: ProjectScanComponent[];
  components: ProjectScanComponent[];
  pageFolders: string[];
  componentFolders: string[];
  trailingSlash: string;
};

export type ProjectResolveImportRequest = { projectPath?: string; fromFile: string; spec: string };
export type ProjectClassesUsedElsewhereRequest = { names: string[]; except: string };

export type ProjectResolveImportResult = { path: string | null };

export type SrcResolveRequest = {
  projectPath?: string;
  fromFile: string;
  spec: string;
};

export type SrcResolveResult = {
  ok?: boolean;
  rel?: string | null;
  [key: string]: unknown;
};

export type SrcReadSymbolRequest = SrcResolveRequest & { name: string };

export type SrcReadSymbolResult =
  | { ok: false; reason?: 'not-found' | 'too-large' }
  | { ok: true; rel: string; text: string; line: number };

export type SrcRelRequest = { projectPath?: string; rel: string };

export type SrcTextResult = { text: string };

export type SrcWriteTextRequest = SrcRelRequest & { text: string };

export type SrcRenameRequest = { projectPath?: string; fromRel: string; toRel: string };

export type CmsFile = {
  rel: string;
  name?: string;
  dir?: string;
  [key: string]: unknown;
};

export type CmsListResult = { files: CmsFile[] };

export type CmsProjectPath = { projectPath?: string };

export type CmsRelRequest = CmsProjectPath & { rel: string };

export type CmsOkResult = { ok: true };

export type CmsDeleteResult = CmsOkResult & { rewritten: string[] };

export type CmsReadResult = { data: unknown };

export type CmsWriteRequest = CmsRelRequest & { data: unknown };

export type CmsCreateRequest = CmsProjectPath & { name: string };

export type CmsCreateResult = { rel: string };

export type CmsMetaResult = { meta: Record<string, unknown> };

export type CmsSetMetaRequest = CmsRelRequest & { fields: unknown };

export type CmsUsageResult = { files: string[] };

export type CmsSetMetaResult = { ok: true };

export type ComponentCreateRequest = {
  projectPath?: string | undefined;
  pagePath?: string | undefined;
  name: string;
  nodes?: unknown[];
  imports?: unknown[];
  props?: string[];
  blank?: boolean;
  folder?: string;
};

export type ComponentCreateFields = {
  pagePath: string;
  name: string;
  nodes?: Node[];
  imports?: PageImport[];
  props?: string[];
  blank?: boolean;
  folder?: string;
};

/** `text` is exactly what was written — convert's undo compares against it (#724). */
export type ComponentCreateResult = { path: string; rel: string; name: string; text: string };
export type ComponentUsageKind = 'page' | 'layout' | 'component' | 'file';
export type ComponentUsageFile = { rel: string; path: string; kind: ComponentUsageKind; count: number };
export type ComponentUsageRequest = { projectPath?: string | undefined; name: string; exclude?: string | null | undefined };
export type ComponentUsageResult = { files: ComponentUsageFile[]; total: number };

export type CssLayersWriteRequest = { cssLayers: CssLayersMarker | null };

export type LayerUpgradeInventoryResult = LayerUpgradeInventory;

export type ProjectChannels = {
  'project:createAstro':            { req: ProjectCreateAstroRequest;            res: ProjectCreateAstroResult };
  'project:createStarter':          { req: ProjectCreateStarterRequest;          res: ProjectCreateStarterResult };
  'project:listGithubRepos':        { req: undefined;                            res: GithubRepoListResult };
  'project:cloneGithub':            { req: ProjectCloneGithubRequest;            res: ProjectCloneGithubResult };
  'project:createAtomDesignSystem': { req: ProjectCreateAtomDesignSystemRequest; res: ProjectCreateAtomDesignSystemResult };
  'project:scaffold':               { req: ProjectScaffoldRequest;               res: ProjectOkResult };
  'project:install':                { req: string | undefined;                   res: ProjectOkResult };
  'project:hasNodeModules':         { req: string | undefined;                   res: boolean };
  'project:scan':                   { req: string | undefined;                   res: ProjectScanResult };
  'project:classes':                { req: string | undefined;                   res: string[] };
  'project:markupClasses':          { req: string | undefined;                   res: string[] };
  'project:classesUsedElsewhere':   { req: ProjectClassesUsedElsewhereRequest;   res: string[] };
  'project:resolveImport':          { req: ProjectResolveImportRequest;          res: ProjectResolveImportResult };
  'project:cssLayers':              { req: string | undefined;                   res: CssLayersMarker | null };
  'project:cssLayersWrite':         { req: CssLayersWriteRequest;                res: { previous: CssLayersMarker | null } };
  'project:layerUpgradeInventory':  { req: string | undefined;                   res: LayerUpgradeInventoryResult };

  'cms:list':    { req: string | undefined; res: CmsListResult };
  'cms:read':    { req: CmsRelRequest;      res: CmsReadResult };
  'cms:write':   { req: CmsWriteRequest;    res: CmsOkResult };
  'cms:create':  { req: CmsCreateRequest;   res: CmsCreateResult };
  'cms:meta':    { req: string | undefined; res: CmsMetaResult };
  'cms:setMeta': { req: CmsSetMetaRequest;  res: CmsSetMetaResult };
  'cms:usage':   { req: CmsRelRequest;      res: CmsUsageResult };
  'cms:delete':  { req: CmsRelRequest;      res: CmsDeleteResult };

  'component:create': { req: ComponentCreateFields; res: ComponentCreateResult };
  'component:usage':  { req: ComponentUsageRequest; res: ComponentUsageResult };

  'src:readSymbol':  { req: SrcReadSymbolRequest; res: SrcReadSymbolResult };
  'src:resolvePath': { req: SrcResolveRequest;    res: SrcResolveResult };
  'src:readText':    { req: SrcRelRequest;        res: SrcTextResult };
  'src:writeText':   { req: SrcWriteTextRequest;  res: ProjectOkResult };
  'src:mkdir':       { req: SrcRelRequest;        res: ProjectOkResult };
  'src:rename':      { req: SrcRenameRequest;     res: ProjectOkResult };
  'src:remove':      { req: SrcRelRequest;        res: ProjectOkResult };
};
