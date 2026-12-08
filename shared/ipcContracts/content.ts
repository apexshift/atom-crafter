export type ContentProjectPath = { projectPath?: string };

export type ContentCollectionSummary = {
  name: string;
  editable?: boolean;
  loader?: unknown;
  hasSchema?: boolean;
  freeform?: boolean;
  error?: string | null;
  count?: number;
  /** Distinguishes WP collections from native Astro loader collections. */
  sourceType?: 'wordpress';
  /** Links back to the sources.json entry id. */
  sourceId?: string;
  /** WP REST API base path, e.g. "posts". Only present when sourceType is "wordpress". */
  restBase?: string;
  [key: string]: unknown;
};

export type ContentCollectionsResult = {
  collections: ContentCollectionSummary[];
  covered?: unknown;
  configPath?: string | undefined;
  missing?: boolean;
  error?: string;
  [key: string]: unknown;
};

export type ContentNameRequest = ContentProjectPath & { name: string };

export type ContentEntriesResult = {
  collection?: Record<string, unknown>;
  entries?: Array<Record<string, unknown>>;
  readOnly?: boolean;
  reason?: string | null;
  idsAreGuesses?: boolean;
  idNote?: string | null;
  shape?: string;
  parsed?: boolean;
  parserNote?: string | null;
  [key: string]: unknown;
};

export type ContentWriteEntryRequest = ContentProjectPath & {
  entry: { file: string; locator?: unknown };
  edits: unknown[];
  body?: unknown;
};

export type ContentWriteEntryResult = { ok: true; changed?: boolean };

export type ContentRenameResult = { files?: string[]; [key: string]: unknown };

export type ContentValidateRequest = ContentProjectPath & {
  collection: string;
  data: unknown;
};

export type ContentValidateResult = { issues?: unknown[] };

export type ContentTargetsResult = { targets: Array<{ id: string; title?: string }> };

export type ContentRenameRequest = ContentNameRequest & { from: string; to: string };

export type ContentCreateEntryRequest = ContentProjectPath & {
  name: string;
  format?: string;
};

export type ContentCreateEntryResult = {
  file: string;
  id: string;
};

export type ContentDeleteEntryRequest = ContentProjectPath & {
  entryFile: string;
};

export type ContentDeleteEntryResult = {
  file: string;
};

export type ContentRenamePlanResult = {
  move?: Record<string, unknown>;
  pointers?: unknown[];
  imageEdits?: unknown[];
  entry?: { id: string; file: string };
  [key: string]: unknown;
};

export type ContentConfigRequest = { force: boolean };

export type ContentConfigResult = {
  collections: unknown[];
  configPath?: string;
  missing?: boolean;
  error?: string;
};

export type ContentCollectionsRequest = string | undefined;

export type ContentLocator = Array<string | number>;

export type ContentEntryEdit = { path: ContentLocator; value?: unknown; rename?: string };

export type ContentEntryWrite = ContentProjectPath & {
  entry: { file: string; locator?: ContentLocator };
  edits: ContentEntryEdit[];
  body?: string;
};

export type ContentSampleEntryRequest = { devUrl?: string; name?: string; id?: string };

export type ContentSampleEntryResult = { entry?: unknown; [key: string]: unknown };

export type ContentChannels = {
  'content:config':      { req: ContentConfigRequest;      res: ContentConfigResult };
  'content:collections': { req: ContentCollectionsRequest; res: ContentCollectionsResult };
  'content:entries':     { req: ContentNameRequest;        res: ContentEntriesResult };
  'content:writeEntry':  { req: ContentEntryWrite;         res: ContentWriteEntryResult };
  'content:validate':    { req: ContentValidateRequest;    res: ContentValidateResult };
  'content:renamePlan':  { req: ContentRenameRequest;      res: ContentRenamePlanResult };
  'content:rename':      { req: ContentRenameRequest;      res: ContentRenameResult };
  'content:createEntry': { req: ContentCreateEntryRequest; res: ContentCreateEntryResult };
  'content:deleteEntry': { req: ContentDeleteEntryRequest; res: ContentDeleteEntryResult };
  'content:targets':     { req: ContentNameRequest;        res: ContentTargetsResult };
  'content:sampleEntry': { req: ContentSampleEntryRequest; res: ContentSampleEntryResult };
};
