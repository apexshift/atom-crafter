// consumer: Manager body for the Components view
import PalettePanel from '../PalettePanel.tsx';
import { ManagerBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { useEditorPanel } from '../../app/editorPanelContext.tsx';
import { usePageStore, selectScan } from '../../client/page/usePageStore.ts';
import { useWorkspaceStore, selectDevUrl, selectCreateRequest } from '../../client/workspace/useWorkspaceStore.ts';
import { useSelectionStore } from '../../client/selection/useSelectionStore.ts';
import { STRUCTURE_TAB } from '../../primitives/ui/managerViewIds.ts';

function ComponentsBody() {
  const scan = usePageStore(selectScan);
  const devUrl = useWorkspaceStore(selectDevUrl);
  const createRequest = useWorkspaceStore(selectCreateRequest);
  const {
    insertNamedComponent,
    beginStructureDrag,
    createFrom,
    createComponentFromSelection,
    createBlankComponent,
    createComponentFolder,
    deleteComponent,
    moveComponent,
    deleteComponentFolder,
    componentUsage,
    pageInstancesOf,
    setManagerView,
    selectPage,
    openComponentFile,
  } = useEditorPanel();
  return (
    <PalettePanel
      components={scan.components}
      folders={scan.componentFolders ?? []}
      devUrl={devUrl}
      onInsert={insertNamedComponent}
      onDragBegin={beginStructureDrag}
      createFrom={createFrom}
      createRequest={createRequest}
      onCreateComponent={(name, options) => {
        void createComponentFromSelection(name, options);
      }}
      onCreateBlankComponent={(name, options) => {
        void createBlankComponent(name, options);
      }}
      onCreateFolder={(name) => {
        void createComponentFolder(name);
      }}
      onDeleteComponent={deleteComponent}
      onMoveComponent={moveComponent}
      onDeleteFolder={deleteComponentFolder}
      onUsage={componentUsage}
      pageInstances={pageInstancesOf}
      onSelectInstance={(id) => {
        setManagerView('manager', STRUCTURE_TAB);
        useSelectionStore.getState().setSelectedId(id);
      }}
      onOpenUsage={(entry) => {
        const page = scan.pages.find((p) => p.path === entry.path);
        if (page) {
          void selectPage(page);
          return;
        }
        const base =
          entry.rel?.split('/').pop() ?? entry.path.split('/').pop() ?? '';
        const name = base.replace(/\.astro$/, '');
        openComponentFile(name, entry.path);
      }}
    />
  );
}

ManagerBodyRegistry.register({
  id: 'components',
  render: () => <ComponentsBody />,
});
