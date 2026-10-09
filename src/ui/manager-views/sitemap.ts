// consumer: Manager rail self-registration for the Site Map view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { SitemapIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'sitemap',
  group: 'nav',
  priority: 12,
  commandId: 'toggleSiteMapPanel',
  Icon: SitemapIcon,
})
