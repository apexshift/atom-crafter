// WordPress connector channels (wp:*): sources, content types, collections,
// field-mapping schemas, project scaffolding. Re-exported from
// ../ipcContracts.ts — import from there.

import type { CmsFieldType } from '../cmsFieldType.ts';

export type WpContentTypeRef = { restBase: string; label: string };

export type WpFieldNamespace = 'core' | 'acf';

export type WpFieldMapping = {
  key: string;
  namespace: WpFieldNamespace;
  type: Exclude<CmsFieldType, 'code'>;
  label: string;
  included: boolean;
};

export type WpCollectionSchema = {
  mappings: WpFieldMapping[];
  inferredAt: string; // ISO 8601 timestamp
};

export type PageNode = {
  id: number;
  slug: string;
  title: string;
  link: string;
  parent: number;
  children: PageNode[];
};

export type WpTestRequest = { url: string };
export type WpTestResult =
  | { ok: true; contentTypes: WpContentTypeRef[] }
  | { ok: false; kind: 'invalid-url' | 'host-unreachable' | 'not-wordpress' | 'no-public-types' };

export type WpSaveRequest = {
  id?: string | null;
  url: string;
  label?: string;
  contentTypes: WpContentTypeRef[];
};

export type WpOkResult = { ok: true };

export type WpIdRequest = { id: string };

export type WpSyncResult =
  | { ok: true; contentTypes: WpContentTypeRef[] }
  | { ok: false; kind: 'invalid-url' | 'host-unreachable' | 'not-wordpress' | 'no-public-types' };

export type WpCollectionGroup = {
  name: string;
  restBase: string;
  items: Record<string, unknown>[];
};

export type WpEntriesRequest = { sourceId: string; restBase: string };

export type WpCollectionsResult = { entries: Record<string, unknown>[]; total: number };

export type WpSourceEntry = {
  id: string;
  type: 'wordpress';
  url: string;
  label?: string;
  enabled?: boolean;
  contentTypes: WpContentTypeRef[];
  pages?: PageNode[];
  schemas?: Record<string, WpCollectionSchema>;
};

export type WpSourcesResult = {
  version: 1;
  sources: WpSourceEntry[];
};

export type WpScaffoldProjectRequest = {
  name: string;
  parentPath: string;
  url: string;
  contentTypes: WpContentTypeRef[];
};

export type WpScaffoldProjectResult = {
  ok: true;
  projectPath: string;
};

export type WpInferSchemaRequest = { sourceId: string; restBase: string };

export type WpInferSchemaResult =
  | { ok: true; schema: WpCollectionSchema }
  | { ok: false; kind: 'invalid-url' | 'host-unreachable' | 'not-wordpress' | 'no-public-types' | 'no-entries' };

export type WpSaveSchemaRequest = { sourceId: string; restBase: string; schema: WpCollectionSchema };
