import type { ComponentProperties, PropertyChange } from '../componentProperties.ts';
import type { Result } from '../result.ts';

export type ComponentPropertiesReadRequest = { projectPath?: string; file: string };
export type ComponentPropertiesEditRequest = ComponentPropertiesReadRequest & { source: string; change: PropertyChange };
export type ComponentPropertyRename = { from: string; to: string };
export type ComponentPropertyRenameRequest = ComponentPropertiesReadRequest & { source: string; rename: ComponentPropertyRename };

export type ComponentPropertiesChannels = {
  'component:properties':     { req: ComponentPropertiesReadRequest; res: ComponentProperties };
  'component:editProperties': { req: ComponentPropertiesEditRequest; res: Result<ComponentProperties> };
  'component:renameProperty': { req: ComponentPropertyRenameRequest; res: Result<ComponentProperties> };
};
