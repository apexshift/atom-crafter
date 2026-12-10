// consumer: Manager body for the Variables view
import VariablesPanel from '../VariablesPanel.tsx';
import { ManagerBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { usePageStore, selectProject } from '../../client/page/usePageStore.ts';
import { useWorkspaceStore, selectVarsGroup } from '../../client/workspace/useWorkspaceStore.ts';

function VariablesBody() {
  const project = usePageStore(selectProject);
  const varsGroup = useWorkspaceStore(selectVarsGroup);
  if (!project) return null;
  return (
    <VariablesPanel
      project={project}
      selected={varsGroup}
      onSelect={(group) => useWorkspaceStore.getState().setVarsGroup(group)}
    />
  );
}

ManagerBodyRegistry.register({
  id: 'variables',
  render: () => <VariablesBody />,
});
