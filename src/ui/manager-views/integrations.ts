// consumer: Manager rail self-registration for the Integrations view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { IntegrationsIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'integrations',
  group: 'design',
  priority: 55,
  commandId: 'toggleIntegrationsPanel',
  Icon: IntegrationsIcon,
})
