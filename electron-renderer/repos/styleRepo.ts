// consumer: IPC boundary for style file operations — used by StylePanel, VariablesView, embed-sources, runBreakpointAction.
import { ipc } from '../platform/ipc';

type StyleSlice = typeof ipc.style;

export function makeStyleRepo(api: StyleSlice) {
  return {
    listFiles:      (projectPath?: string) => api.listFiles(projectPath),
    listAstroFiles: (projectPath?: string) => api.listAstroFiles(projectPath),
    readFile:       (filePath: string) => api.readFile(filePath),
    writeFile:      (payload: Parameters<StyleSlice['writeFile']>[0]) => api.writeFile(payload),
  };
}

export type StyleRepo = ReturnType<typeof makeStyleRepo>;

export const styleRepo: StyleRepo = makeStyleRepo(ipc.style);
