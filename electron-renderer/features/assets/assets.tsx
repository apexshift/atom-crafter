// consumer: Manager body for the Assets view
import AssetsPanel from './AssetsPanel.tsx';
import { ManagerBodyRegistry } from '../../panels/PanelBodyRegistry.ts';
import { useEditorPanel } from '../../panels/editorPanelContext.tsx';
import { usePageStore, selectProject } from '../../client/page/usePageStore.ts';
import { useWorkspaceStore, selectAssetPick } from '../../client/workspace/useWorkspaceStore.ts';

function AssetsBody() {
  const project = usePageStore(selectProject);
  const assetPick = useWorkspaceStore(selectAssetPick);
  const { showToast, openAssetFile, endAssetPick, pushCommand } = useEditorPanel();
  if (!project) return null;
  return (
    <AssetsPanel
      project={project}
      showToast={showToast}
      onOpenFile={openAssetFile}
      pick={assetPick}
      onPickCancel={endAssetPick}
      onRecordUndo={pushCommand}
    />
  );
}

ManagerBodyRegistry.register({
  id: 'assets',
  render: () => <AssetsBody />,
});
