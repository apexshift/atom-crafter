export type TrailingSlashMode = 'always' | 'never' | 'ignore';

export type DevStartResult = {
  url: string;
  external?: boolean;
  bare?: boolean;
  trailingSlash?: TrailingSlashMode;
};

export type DevOkResult = { ok: true };

export type DevProbeResult = { ok: boolean; status: number };

export type DevDiagnoseKind = 'unknown' | 'no-node' | 'no-deps' | 'node-too-old';

export type DevDiagnoseResult = {
  kind: DevDiagnoseKind;
  nodePath: string | null;
  nodeVersion: string | null;
  astroVersion: string | null;
  requires: string | null;
  launchedFromGui: boolean;
};

export type DevProjectPathRequest = { projectPath?: string };

export type PreviewAtCommitRequest = { ref: string };
export type PreviewAtCommitResult = { url: string; ref: string; reused: boolean };

export type InjectedRoute = {
  route: string;
  entrypoint: string | null;
  from: string | null;
  params: unknown[];
};

export type InjectedRoutesResult = { routes: InjectedRoute[] };

export type DevServerChannels = {
  'dev:start':              { req: string | undefined;     res: DevStartResult };
  'dev:stop':               { req: undefined;              res: DevOkResult };
  'dev:probe':              { req: string;                 res: DevProbeResult };
  'dev:diagnose':           { req: string | undefined;     res: DevDiagnoseResult };
  'preview:atCommit':       { req: PreviewAtCommitRequest; res: PreviewAtCommitResult };
  'preview:stop':           { req: DevProjectPathRequest;  res: DevOkResult };
  'project:injectedRoutes': { req: DevProjectPathRequest;  res: InjectedRoutesResult };
};
