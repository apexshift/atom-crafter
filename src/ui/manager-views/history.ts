// consumer: Manager rail self-registration for the History view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { HistoryIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'history',
  group: 'history',
  priority: 90,
  commandId: 'toggleHistoryPanel',
  Icon: HistoryIcon,
})
