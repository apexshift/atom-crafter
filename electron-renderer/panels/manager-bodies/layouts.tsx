// consumer: Manager body for the Layouts view
import LayoutsPanel from '../LayoutsPanel.tsx';
import { ManagerBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { useEditorPanel } from '../../app/editorPanelContext.tsx';
import { usePageStore, selectScan } from '../../client/page/usePageStore.ts';

function LayoutsBody() {
  const scan = usePageStore(selectScan);
  const { insertNamedComponent, beginStructureDrag } = useEditorPanel();
  return (
    <LayoutsPanel
      layouts={scan.layouts}
      onInsert={insertNamedComponent}
      onDragBegin={beginStructureDrag}
    />
  );
}

ManagerBodyRegistry.register({
  id: 'layouts',
  title: <h2>Layouts</h2>,
  render: () => <LayoutsBody />,
});
