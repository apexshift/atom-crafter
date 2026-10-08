// consumer: Manager rail self-registration for the Variables view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { VariableIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'variables',
  group: 'design',
  priority: 60,
  commandId: 'toggleVariablesPanel',
  Icon: VariableIcon,
})
