import type { ColumnGuidesSettings } from '../columnGuides.ts';

export type ColumnGuidesWriteResult = { ok: true };

export type ColumnGuidesChannels = {
  'column-guides:read':  { req: undefined;            res: ColumnGuidesSettings };
  'column-guides:write': { req: ColumnGuidesSettings; res: ColumnGuidesWriteResult };
};
