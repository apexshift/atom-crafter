// consumer: Manager body for the Sitemap view
import SiteMapPanel from '../SiteMapPanel.tsx';
import type { ScanPage } from '../PagesPanel.tsx';
import { ManagerBodyRegistry } from '../PanelBodyRegistry.ts';
import { useEditorPanel } from '../editorPanelContext.tsx';
import {
  usePageStore,
  selectScan,
  selectCurrentPage,
  selectInjectedRoutes,
} from '../../page/usePageStore.ts';

function asScanPage(page: { path?: string; name?: string; route?: unknown } | null): ScanPage | null {
  if (!page?.path || typeof page.route !== 'string') return null;
  return { path: page.path, name: page.name ?? '', route: page.route };
}

function SitemapBody() {
  const scan = usePageStore(selectScan);
  const currentPage = usePageStore(selectCurrentPage);
  const injectedRoutes = usePageStore(selectInjectedRoutes);
  const { selectRoute, selectPage } = useEditorPanel();
  return (
    <SiteMapPanel
      scan={scan}
      currentPage={asScanPage(currentPage)}
      injectedRoutes={injectedRoutes}
      onSelectRoute={selectRoute}
      onSelect={selectPage}
    />
  );
}

ManagerBodyRegistry.register({
  id: 'sitemap',
  render: () => <SitemapBody />,
});
