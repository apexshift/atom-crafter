// consumer: Manager rail self-registration for the CMS view
import { PanelViewRegistry } from '../PanelViewRegistry.ts'
import { CmsIcon } from '../../icons/index.ts'

PanelViewRegistry.register({
  id: 'cms',
  group: 'media',
  priority: 80,
  commandId: 'toggleCmsPanel',
  Icon: CmsIcon,
})
