// consumer: Manager body for the Pages view
import { useCallback, useEffect, useRef, useState } from 'react';
import PagesPanel, { type ScanPage } from '../PagesPanel.tsx';
import { pageRepo } from '../../repos/pageRepo.ts';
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
  const [pageOrder, setPageOrder] = useState<string[]>([]);
  const pageOrderRef = useRef(pageOrder);
  pageOrderRef.current = pageOrder;

  useEffect(() => {
    if (!project?.path) {
      setPageOrder([]);
      return;
    }
    let cancelled = false;
    void pageRepo.getOrder().then((result) => {
      if (cancelled || !result.ok || !Array.isArray(result.value?.order)) return;
      setPageOrder(result.value.order);
    });
    return () => {
      cancelled = true;
    };
  }, [project?.path, scan]);

  const reorderPages = useCallback(async (order: string[]) => {
    const previous = pageOrderRef.current;
    pageOrderRef.current = order;
    setPageOrder(order);
    const result = await pageRepo.reorder({ order });
    if (!result.ok || !Array.isArray(result.value?.order)) {
      pageOrderRef.current = previous;
      setPageOrder(previous);
      return;
    }
    pageOrderRef.current = result.value.order;
    setPageOrder(result.value.order);
  }, []);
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
      pageOrder={pageOrder}
      onReorder={(order) => void reorderPages(order)}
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
