// consumer: Manager body for the CMS view
import CmsPanel from '../CmsPanel.tsx';
import { ManagerBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { useEditorPanel } from '../../app/editorPanelContext.tsx';
import { usePageStore, selectProject } from '../../client/page/usePageStore.ts';
import {
  useWorkspaceStore,
  selectCmsRel,
  selectContentName,
  selectCmsTick,
  selectWpCollectionMeta,
} from '../../client/workspace/useWorkspaceStore.ts';
import { useSelectionStore } from '../../client/selection/useSelectionStore.ts';

function CmsBody() {
  const project = usePageStore(selectProject);
  const cmsRel = useWorkspaceStore(selectCmsRel);
  const contentName = useWorkspaceStore(selectContentName);
  const cmsTick = useWorkspaceStore(selectCmsTick);
  const wpCollectionMeta = useWorkspaceStore(selectWpCollectionMeta);
  const { showToast, openFileSrcRel, setManagerView } = useEditorPanel();
  if (!project) return null;
  return (
    <CmsPanel
      project={project}
      selectedRel={cmsRel}
      selectedContent={contentName ?? wpCollectionMeta?.name ?? null}
      onSelectContent={(name) => {
        useWorkspaceStore.getState().setContentName(name);
        if (!name) useWorkspaceStore.getState().setWpCollectionMeta(null);
        if (name) {
          useWorkspaceStore.getState().setWpCollectionMeta(null);
          useWorkspaceStore.getState().setCmsRel(null);
          useWorkspaceStore.getState().setCmsSettings(false);
        }
      }}
      onSelectWpCollection={(meta) => {
        useWorkspaceStore.getState().setWpCollectionMeta(meta);
        useWorkspaceStore.getState().setContentName(null);
        if (meta) {
          useWorkspaceStore.getState().setCmsRel(null);
          useWorkspaceStore.getState().setCmsSettings(false);
        }
      }}
      currentFile={openFileSrcRel}
      refreshKey={cmsTick}
      onSelect={(r) => {
        useWorkspaceStore.getState().setCmsRel(r);
        useWorkspaceStore.getState().setCmsSettings(false);
        if (r) {
          useWorkspaceStore.getState().setContentName(null);
          useWorkspaceStore.getState().setWpCollectionMeta(null);
        }
        if (!r) useSelectionStore.getState().setSelectedId(null);
      }}
      onOpenSettings={(r) => {
        useWorkspaceStore.getState().setCmsRel(r);
        useWorkspaceStore.getState().setCmsSettings(true);
      }}
      onOpenDataSources={() => setManagerView('manager', 'data-sources')}
      showToast={showToast}
    />
  );
}

ManagerBodyRegistry.register({
  id: 'cms',
  render: () => <CmsBody />,
});
