// consumer: Manager body for the Framework view
import FrameworkPanel from '../FrameworkPanel.tsx';
import { ManagerBodyRegistry } from '../PanelBodyRegistry.ts';
import { useEditorPanel } from '../editorPanelContext.tsx';
import { usePageStore, selectProject } from '../../page/usePageStore.ts';

function FrameworkBody() {
  const project = usePageStore(selectProject);
  const { showToast } = useEditorPanel();
  if (!project) return null;
  return <FrameworkPanel project={project} showToast={showToast} />;
}

ManagerBodyRegistry.register({
  id: 'framework',
  render: () => <FrameworkBody />,
});
