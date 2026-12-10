// consumer: Manager body for the Design System view
import FrameworkPanel from '../FrameworkPanel.tsx';
import { ColorSwatch } from '../../app/designSystemStyle.tsx';
import { ManagerBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { useEditorPanel } from '../../app/editorPanelContext.tsx';
import { usePageStore, selectProject } from '../../client/page/usePageStore.ts';

function FrameworkBody() {
  const project = usePageStore(selectProject);
  const { showToast } = useEditorPanel();
  if (!project) return null;
  return <FrameworkPanel project={project} showToast={showToast} ColorSwatch={ColorSwatch} />;
}

ManagerBodyRegistry.register({
  id: 'design-system',
  render: () => <FrameworkBody />,
});
