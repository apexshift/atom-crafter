// consumer: Manager rail self-registration for the Navigator view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { NavigatorIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'navigator',
  group: 'definition',
  priority: 10,
  commandId: 'toggleNavigatorPanel',
  Icon: NavigatorIcon,
})
