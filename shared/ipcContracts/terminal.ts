export type TerminalStartRequest = { id: string; cwd: string; autoLaunch: string };
export type TerminalStartResult = { ok: true; id: string } | { ok: false; error: string };

export type TerminalResizeRequest = { id: string; cols: number; rows: number };
export type TerminalCloseRequest = { id: string };
export type TerminalOkResult = { ok: boolean };

export type TerminalClipboardImageRequest = { bytes: Uint8Array; mime?: string };
export type TerminalClipboardImageResult = { ok: true; path: string } | { ok: false; error: string };

export type TerminalChannels = {
  'terminal:start':          { req: TerminalStartRequest;          res: TerminalStartResult };
  'terminal:resize':         { req: TerminalResizeRequest;         res: TerminalOkResult };
  'terminal:close':          { req: TerminalCloseRequest;          res: TerminalOkResult };
  'terminal:clipboardImage': { req: TerminalClipboardImageRequest; res: TerminalClipboardImageResult };
};
