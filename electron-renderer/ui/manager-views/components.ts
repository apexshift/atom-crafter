// consumer: Manager rail self-registration for the Components view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { ComponentFillIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'components',
  group: 'library',
  priority: 40,
  commandId: 'toggleComponentsPanel',
  Icon: ComponentFillIcon,
})
