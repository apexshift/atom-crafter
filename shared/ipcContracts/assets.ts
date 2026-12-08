export type AssetsListRequest = string | undefined;

export type AssetEntry = {
  rel: string;
  name: string;
  parent: string;
  isDir: boolean;
  root?: string;
  isRoot?: boolean;
  size?: number;
  abs?: string;
};

export type AssetsListResult = {
  entries: AssetEntry[];
  missing: boolean;
};

export type AssetsProjectPath = { projectPath?: string };

export type AssetsDestRequest = AssetsProjectPath & { destRel: string };

export type AssetsUploadRequest = AssetsDestRequest & { filePaths: string[] };

export type AssetsMoveRequest = AssetsProjectPath & { fromRel: string; toDirRel: string };

export type AssetsRenameRequest = AssetsProjectPath & { rel: string; newName: string };

export type AssetsRelRequest = AssetsProjectPath & { rel: string };

export type AssetsMkdirRequest = AssetsProjectPath & { parentRel: string; name: string };

export type AssetsMutationResult = { ok: boolean };

export type AssetsUploadResult = { added: number };

export type AssetsReadTextRequest = AssetsRelRequest;
export type AssetsReadTextResult = { text: string };
export type AssetsWriteTextRequest = AssetsRelRequest & { text: string };

export type AssetsDimensionsRequest = AssetsRelRequest;

export type AssetsDimensionsResult = { dims: { w: number; h: number } | null };

export type AssetsChannels = {
  'assets:list':       { req: AssetsListRequest;       res: AssetsListResult };
  'assets:pickUpload': { req: AssetsDestRequest;       res: AssetsUploadResult };
  'assets:upload':     { req: AssetsUploadRequest;     res: AssetsUploadResult };
  'assets:move':       { req: AssetsMoveRequest;       res: AssetsMutationResult };
  'assets:rename':     { req: AssetsRenameRequest;     res: AssetsMutationResult };
  'assets:delete':     { req: AssetsRelRequest;        res: AssetsMutationResult };
  'assets:readText':   { req: AssetsReadTextRequest;   res: AssetsReadTextResult };
  'assets:writeText':  { req: AssetsWriteTextRequest;  res: AssetsMutationResult };
  'assets:mkdir':      { req: AssetsMkdirRequest;      res: AssetsMutationResult };
  'assets:dimensions': { req: AssetsDimensionsRequest; res: AssetsDimensionsResult };
};
