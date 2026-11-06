// consumer: Manager body for the Integrations view
import IntegrationsPanel from '../IntegrationsPanel.tsx';
import { ManagerBodyRegistry } from '../PanelBodyRegistry.ts';
import { usePageStore, selectProject } from '../../page/usePageStore.ts';

function IntegrationsBody() {
  const project = usePageStore(selectProject);
  if (!project) return null;
  return <IntegrationsPanel project={project} />;
}

ManagerBodyRegistry.register({
  id: 'integrations',
  render: () => <IntegrationsBody />,
});
