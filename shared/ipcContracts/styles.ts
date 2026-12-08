import type { Digest } from '../domain/paths.ts';

export type StyleFileInfo = {
  path: string;
  rel?: string;
  name?: string;
  size?: number;
  [key: string]: unknown;
};

export type StyleFilesResult = { files: StyleFileInfo[] };

export type StyleReadResult = { css: string; digest?: Digest };

export type WriteConflict = {
  ok: false;
  code: 'conflict';
  message: string;
  diskDigest: Digest;
  diskText: string;
  localText: string;
};

export type StyleWriteRequest = { filePath: string; css: string; baseDigest: Digest | null };

export type StyleWriteResult =
  | { ok: true; digest: Digest }
  | WriteConflict;

export type StyleListRequest = string | undefined;

export type StyleChannels = {
  'style:listFiles':       { req: StyleListRequest;  res: StyleFilesResult };
  'style:listAstroStyles': { req: StyleListRequest;  res: StyleFilesResult };
  'style:readFile':        { req: string;            res: StyleReadResult };
  'style:writeFile':       { req: StyleWriteRequest; res: StyleWriteResult };
};
