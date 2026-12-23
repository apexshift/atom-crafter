export type ProjectDialogResult = {
  canceled?: boolean;
  error?: string;
  projectPath?: string;
  [key: string]: unknown;
};

export type RecentsRefreshResult = {
  thumb?: string | null;
  stale?: boolean;
  [key: string]: unknown;
};

export type AppOkResult = { ok: true };
export type AppSettings = { sound: boolean };
export type RecentProject = {
  path: string;
  thumb: string | null;
  stale: boolean;
  canRefresh: boolean;
  [key: string]: unknown;
};
export type RecentsRefreshThumbRequest = { projectPath: string; knownUrl: string | null; background: boolean };
export type SelectionCopyRequest = { projectPath?: string; keys: string[] };
export type SelectionCopyResult = { ok: false } | { ok: true; count: number };

export type AppChannels = {
  'project:pending':      { req: undefined;                  res: string | null };
  'project:close':        { req: string | null;              res: AppOkResult };
  'project:openDialog':   { req: undefined;                  res: ProjectDialogResult };
  'project:newDialog':    { req: undefined;                  res: ProjectDialogResult };
  'project:parentDialog': { req: undefined;                  res: ProjectDialogResult };
  'native:copy':          { req: undefined;                  res: AppOkResult };
  'native:cut':           { req: undefined;                  res: AppOkResult };
  'native:paste':         { req: undefined;                  res: AppOkResult };
  'native:undo':          { req: undefined;                  res: AppOkResult };
  'native:redo':          { req: undefined;                  res: AppOkResult };
  'settings:get':         { req: undefined;                  res: AppSettings };
  'recents:list':         { req: undefined;                  res: RecentProject[] };
  'recents:add':          { req: string;                     res: AppOkResult };
  'recents:remove':       { req: string;                     res: AppOkResult };
  'recents:refreshThumb': { req: RecentsRefreshThumbRequest; res: RecentsRefreshResult };
  'selection:copy':       { req: SelectionCopyRequest;       res: SelectionCopyResult };
  'shell:openExternal':   { req: string | null;              res: AppOkResult };
};
