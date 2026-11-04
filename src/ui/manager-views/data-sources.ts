// consumer: Manager rail self-registration for the Data Sources view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { IntegrationsIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'data-sources',
  group: 'media',
  priority: 85,
  commandId: 'toggleDataSourcesPanel',
  Icon: IntegrationsIcon,
})
