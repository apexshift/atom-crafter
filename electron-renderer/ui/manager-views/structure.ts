// consumer: Manager rail self-registration for the Structure view
import { STRUCTURE_TAB } from '../managerViewIds.ts'
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { StructureIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: STRUCTURE_TAB,
  group: 'definition',
  priority: 10,
  commandId: 'toggleStructurePanel',
  Icon: StructureIcon,
})
