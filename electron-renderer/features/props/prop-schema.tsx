// consumer: Manager body for the Prop Schema view
import ComponentPropertiesPanel from './ComponentPropertiesPanel.tsx';
import { ManagerBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { useEditorPanel } from '../../app/editorPanelContext.tsx';
import { usePageStore, selectProject } from '../../client/page/usePageStore.ts';
import { PROP_SCHEMA_TAB } from '../../primitives/ui/managerViewIds.ts';

function PropSchemaBody() {
  const project = usePageStore(selectProject);
  const { definitionPath, flushSave } = useEditorPanel();
  if (!definitionPath) return null;
  return (
    <ComponentPropertiesPanel
      projectPath={project?.path ?? null}
      file={definitionPath}
      flushPendingWrites={flushSave}
      onWritten={() => {
        if (project) void usePageStore.getState().rescan(project.path);
      }}
    />
  );
}

ManagerBodyRegistry.register({
  id: PROP_SCHEMA_TAB,
  title: <h2>Component Props</h2>,
  render: () => <PropSchemaBody />,
});
