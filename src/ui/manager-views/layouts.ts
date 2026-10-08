// consumer: Manager rail self-registration for the Layouts view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { LayoutIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'layouts',
  group: 'library',
  priority: 30,
  commandId: 'toggleLayoutsPanel',
  Icon: LayoutIcon,
})
