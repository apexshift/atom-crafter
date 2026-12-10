import { registerLayoutsBody } from '../features/layouts/layouts.tsx';
import { useEditorPanel } from './editorPanelContext.tsx';
import { ManagerBodyRegistry } from './PanelBodyRegistry.ts';

registerLayoutsBody(ManagerBodyRegistry, useEditorPanel);
