// consumer: Manager rail self-registration for the Pages view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { PagePanelIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'pages',
  group: 'library',
  priority: 20,
  commandId: 'togglePagesPanel',
  Icon: PagePanelIcon,
})
