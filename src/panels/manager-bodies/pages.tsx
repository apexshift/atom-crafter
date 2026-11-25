// consumer: Manager body for the Pages view
import PagesPanel, { type ScanPage } from '../PagesPanel.tsx';
import { ManagerBodyRegistry } from '../PanelBodyRegistry.ts';
import { useEditorPanel } from '../editorPanelContext.tsx';
import {
  usePageStore,
  selectScan,
  selectCurrentPage,
  selectInjectedRoutes,
  selectProject,
} from '../../page/usePageStore.ts';

function asScanPage(page: { path?: string; name?: string; route?: unknown } | null): ScanPage | null {
  if (!page?.path || typeof page.route !== 'string') return null;
  return { path: page.path, name: page.name ?? '', route: page.route };
}

function PagesBody() {
  const scan = usePageStore(selectScan);
  const currentPage = usePageStore(selectCurrentPage);
  const injectedRoutes = usePageStore(selectInjectedRoutes);
  const project = usePageStore(selectProject);
  const {
    selectRoute,
    selectPage,
    createPage,
    deletePage,
    movePageTo,
    renamePageTo,
    createPageFolder,
    renamePageFolder,
    deletePageFolder,
  } = useEditorPanel();
  return (
    <PagesPanel
      scan={scan}
      currentPage={asScanPage(currentPage)}
      injectedRoutes={injectedRoutes}
      onSelectRoute={selectRoute}
      onSelect={selectPage}
      onCreate={createPage}
      onDelete={deletePage}
      onRescan={() => {
        if (project?.path) void usePageStore.getState().rescan(project.path);
      }}
      onMovePage={movePageTo}
      onRenamePage={renamePageTo}
      onCreateFolder={createPageFolder}
      onRenameFolder={renamePageFolder}
      onDeleteFolder={deletePageFolder}
    />
  );
}

ManagerBodyRegistry.register({
  id: 'pages',
  dataTour: 'pages-panel',
  render: () => <PagesBody />,
});
