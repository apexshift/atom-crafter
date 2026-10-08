// consumer: Manager rail self-registration for the Pages view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { PagePanelIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'pages',
  group: 'nav',
  priority: 10,
  commandId: 'togglePagesPanel',
  Icon: PagePanelIcon,
})
