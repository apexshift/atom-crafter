// consumer: Manager body for the Navigator view
import StructurePanel from '../StructurePanel.tsx';
import { ManagerBodyRegistry } from '../PanelBodyRegistry.ts';
import { useEditorPanel } from '../editorPanelContext.tsx';
import { usePageStore, selectScan, selectCurrentPage } from '../../page/usePageStore.ts';
import { useSelectionStore, selectSelectedId, selectRevealTick } from '../../selection/useSelectionStore.ts';

function NavigatorBody() {
  const scan = usePageStore(selectScan);
  const currentPage = usePageStore(selectCurrentPage);
  const selectedId = useSelectionStore(selectSelectedId);
  const revealTick = useSelectionStore(selectRevealTick);
  const {
    pageState,
    currentLayoutName,
    emptyNodeIds,
    hiddenNodeIds,
    inertNodeIds,
    liveClassesById,
    openComponentAtNode,
    applyLayout,
    addComponent,
    moveNode,
    removeNode,
    copyNode,
    duplicateNode,
    convertNode,
    unlinkNode,
    canConvertNode,
    canUnlinkNode,
    pasteNode,
    hasClipboard,
    setRawSource,
  } = useEditorPanel();
  const setSelectedId = useSelectionStore((s) => s.setSelectedId);
  const setHoverNodeId = useSelectionStore((s) => s.setHoverNodeId);
  return (
    <StructurePanel
      pageState={pageState}
      currentPage={currentPage}
      layouts={scan.layouts}
      currentLayoutName={currentLayoutName}
      selectedId={selectedId}
      emptyNodeIds={emptyNodeIds}
      hiddenNodeIds={hiddenNodeIds}
      inertNodeIds={inertNodeIds}
      liveClassesById={liveClassesById}
      revealTick={revealTick}
      onSelect={(id) => setSelectedId(id)}
      onHoverNode={setHoverNodeId}
      onOpenComponent={openComponentAtNode}
      onChangeLayout={applyLayout}
      onDropComponent={addComponent}
      onMoveNode={moveNode}
      onRemoveNode={removeNode}
      onCopyNode={copyNode}
      onDuplicateNode={duplicateNode}
      onConvertNode={convertNode}
      onUnlinkNode={unlinkNode}
      canUnlinkNode={canUnlinkNode}
      canConvertNode={canConvertNode}
      onPasteNode={pasteNode}
      hasClipboard={hasClipboard}
      onRawChange={setRawSource}
    />
  );
}

ManagerBodyRegistry.register({
  id: 'navigator',
  dataTour: 'navigator-panel',
  render: () => <NavigatorBody />,
});
