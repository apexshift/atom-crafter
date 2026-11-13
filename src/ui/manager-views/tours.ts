// consumer: Manager rail self-registration for the Tours footer tab
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { CompassIcon } from '../../icons/index.ts'
import { TOURS_TAB } from '../managerViewIds.ts'

PanelViewRegistry.register({
  id: TOURS_TAB,
  group: 'footer',
  slot: 'footer',
  priority: 100,
  commandId: 'showTours',
  Icon: CompassIcon,
})
