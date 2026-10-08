// consumer: Manager rail self-registration for the Framework view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { FrameworkIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'framework',
  group: 'design',
  priority: 50,
  commandId: 'toggleFrameworkPanel',
  Icon: FrameworkIcon,
})
