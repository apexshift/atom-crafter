// consumer: Manager rail self-registration for the Design System view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { FrameworkIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'design-system',
  group: 'design',
  priority: 10,
  commandId: 'toggleDesignSystemPanel',
  Icon: FrameworkIcon,
  visibleFor: (ctx) => ctx.designSystem === true,
})
