import type { ReactElement } from 'react';
import LayoutsPanel from './LayoutsPanel.tsx';
import { usePageStore, selectScan } from '../../client/page/usePageStore.ts';

export function registerLayoutsBody(
  ManagerBodyRegistry: {
    register: (entry: { id: string; title: ReactElement; render: () => ReactElement }) => void;
  },
  useEditorPanel: () => {
    insertNamedComponent: (name: string) => void;
    beginStructureDrag: () => void;
  },
) {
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
}
