// consumer: Inspector body for the Props view
import { InspectorBodyRegistry } from '../PanelBodyRegistry.ts';
import { InstancePropsBody } from './InstancePropsBody.tsx';

InspectorBodyRegistry.register({
  id: 'props',
  render: () => <InstancePropsBody mode="props" />,
});
