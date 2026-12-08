import type { FrameworkSettings } from '../frameworkSettings';

export type FrameworkWriteRequest = {
  settings: FrameworkSettings;
  css: string;
};

export type DesignSystemWritePayload = {
  settings: object;
  css: string;
};

export type FrameworkWriteResult = {
  ok: true;
  needsManualImport?: boolean;
};

export type DesignSystemJson = string | number | boolean | null | DesignSystemJson[] | { [key: string]: DesignSystemJson };

export type DesignSystemReadResult = DesignSystemJson;

export type DesignSystemChannels = {
  'design-system:entitled': { req: string | undefined;         res: boolean };
  'design-system:read':     { req: undefined;                  res: DesignSystemReadResult };
  'design-system:write':    { req: DesignSystemWritePayload;   res: FrameworkWriteResult };
  'design-system:remove':   { req: undefined;                  res: { ok: true } };
};
