// consumer: Manager body for the Data Sources view
import DataSourcesPanel from './DataSourcesPanel.tsx';
import { ManagerBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { useEditorPanel } from '../../app/editorPanelContext.tsx';
import { usePageStore, selectProject } from '../../client/page/usePageStore.ts';

function DataSourcesBody() {
  const project = usePageStore(selectProject);
  const { showToast, setManagerView, openLayerUpgrade } = useEditorPanel();
  if (!project) return null;
  return (
    <DataSourcesPanel
      project={project}
      showToast={showToast}
      onOpenCms={() => setManagerView('manager', 'cms')}
      onUpgradeStyles={openLayerUpgrade}
    />
  );
}

ManagerBodyRegistry.register({
  id: 'data-sources',
  render: () => <DataSourcesBody />,
});
