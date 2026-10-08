// consumer: Manager rail self-registration for the Assets view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { AssetManagerIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'assets',
  group: 'media',
  priority: 70,
  commandId: 'toggleAssetsPanel',
  Icon: AssetManagerIcon,
})
