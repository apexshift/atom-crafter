import { registerComponentsBody } from '../features/components/components.tsx';
import { componentNameError, toComponentName } from '../features/props/component-model/componentName.js';
import { useEditorPanel } from './editorPanelContext.tsx';
import { ManagerBodyRegistry } from './PanelBodyRegistry.ts';

registerComponentsBody(ManagerBodyRegistry, useEditorPanel, {
  toComponentName,
  componentNameError,
});
