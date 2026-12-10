import type { ReactNode } from 'react';
import PalettePanel, { type CreateFromSelection, type PalettePanelProps } from './PalettePanel.tsx';
import { usePageStore, selectScan } from '../../client/page/usePageStore.ts';
import { useWorkspaceStore, selectDevUrl, selectCreateRequest } from '../../client/workspace/useWorkspaceStore.ts';
import { useSelectionStore } from '../../client/selection/useSelectionStore.ts';
import { STRUCTURE_TAB } from '../../primitives/ui/managerViewIds.ts';

export function registerComponentsBody(
  ManagerBodyRegistry: { register: (entry: { id: string; render: () => ReactNode }) => void },
  useEditorPanel: () => {
    insertNamedComponent: (name: string) => void;
    beginStructureDrag: () => void;
    createFrom: CreateFromSelection | null;
    createComponentFromSelection: PalettePanelProps['onCreateComponent'];
    createBlankComponent: PalettePanelProps['onCreateBlankComponent'];
    createComponentFolder: NonNullable<PalettePanelProps['onCreateFolder']>;
    deleteComponent: NonNullable<PalettePanelProps['onDeleteComponent']>;
    moveComponent: NonNullable<PalettePanelProps['onMoveComponent']>;
    deleteComponentFolder: NonNullable<PalettePanelProps['onDeleteFolder']>;
    componentUsage: NonNullable<PalettePanelProps['onUsage']>;
    pageInstancesOf: NonNullable<PalettePanelProps['pageInstances']>;
    setManagerView: (panel: 'manager' | 'inspector', view: string) => void;
    selectPage: (page: { path: string; name: string; route: string }) => void | Promise<void>;
    openComponentFile: (name: string, filePath: string) => void;
  },
  names: Pick<PalettePanelProps, 'toComponentName' | 'componentNameError'>,
) {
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
      toComponentName={names.toComponentName}
      componentNameError={names.componentNameError}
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
}
