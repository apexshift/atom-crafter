import { readProjectMeta } from './project/projectMeta.ts';
import { readRecents } from './recents.ts';
import { readSettings } from './settings.ts';

export const savedStateProbe = { readSettings, readRecents, readProjectMeta };
