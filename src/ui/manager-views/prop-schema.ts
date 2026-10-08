// consumer: Manager rail self-registration for the Component Props (prop schema) view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { ComponentPropertiesIcon } from '../../icons/index.ts'
import { PROP_SCHEMA_TAB } from '../../panels/propSchemaGate.ts'

PanelViewRegistry.register({
  id: PROP_SCHEMA_TAB,
  group: 'definition',
  priority: 0,
  commandId: 'togglePropSchemaPanel',
  Icon: ComponentPropertiesIcon,
  visibleFor: (ctx) => ctx.definitionOpen,
})
