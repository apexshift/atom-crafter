// consumer: main-process handlers for channels in shared IpcChannels (pages today; #688 D6).
// `ipcMain.handle` types its payload as `any`, so each handler used to declare
// its own loose bag. Registering through here ties the payload and result to
// the channel name, the same map the bridge and preload read.
import { ipcMain } from 'electron';
import type { IpcChannel, IpcRequest, IpcResponse } from '../shared/ipcContracts.ts';

export type ParseRequest<C extends IpcChannel> = (raw: unknown) => IpcRequest<C>;

export function handle<C extends IpcChannel>(
  channel: C,
  parse: ParseRequest<C>,
  fn: (payload: IpcRequest<C>) => Promise<IpcResponse<C>> | IpcResponse<C>,
): void {
  ipcMain.handle(channel, async (_e, raw: unknown) => fn(parseOrThrow(channel, parse, raw)));
}

function parseOrThrow<C extends IpcChannel>(channel: C, parse: ParseRequest<C>, raw: unknown): IpcRequest<C> {
  try {
    return parse(raw);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    throw new Error(`${channel}: ${message}`);
  }
}
