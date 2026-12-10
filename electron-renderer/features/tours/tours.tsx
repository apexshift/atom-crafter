// consumer: Manager body for the Tours view
import { ManagerBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { ToursPanel } from './ToursPanel.tsx';
import { TOURS_TAB } from '../../primitives/ui/managerViewIds.ts';

ManagerBodyRegistry.register({
  id: TOURS_TAB,
  title: <h2>Tours</h2>,
  render: () => <ToursPanel />,
});
