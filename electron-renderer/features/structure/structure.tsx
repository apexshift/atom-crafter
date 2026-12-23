// consumer: Manager body for the Structure view
import StructurePanel from './StructurePanel.tsx';
import { ManagerBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { STRUCTURE_TAB } from '../../primitives/ui/managerViewIds.ts';
import { useEditorPanel } from '../../app/editorPanelContext.tsx';
import { usePageStore, selectScan, selectCurrentPage } from '../../client/page/usePageStore.ts';
import { useSelectionStore, selectPseudoScope, selectAnchorId, selectSelectedIds, selectRevealTick } from '../../client/selection/useSelectionStore.ts';

function StructureBody() {
  const scan = usePageStore(selectScan);
  const currentPage = usePageStore(selectCurrentPage);
  const selectedId = useSelectionStore(selectAnchorId);
  const selectedIds = useSelectionStore(selectSelectedIds);
  const pseudoScope = useSelectionStore(selectPseudoScope);
  const revealTick = useSelectionStore(selectRevealTick);
  const {
    pageState,
    currentLayoutName,
    emptyNodeIds,
    hiddenNodeIds,
    inertNodeIds,
    beforeIds,
    afterIds,
    liveClassesById,
    liveTagsById,
    insertables,
    insertFromStructure,
    openStructureInsertSearch,
    applyLayout,
    addComponent,
    moveNode,
    removeNode,
    setNodesHidden,
    copyNode,
    duplicateNode,
    convertNode,
    unlinkNode,
    canConvertNode,
    canUnlinkNode,
    pasteNode,
    hasClipboard,
    moveToClass,
    changeElementTag,
    openComponentAtNode,
    setNodeComment,
    setRawSource,
  } = useEditorPanel();
  const setSelectedId = useSelectionStore((s) => s.setSelectedId);
  const setPseudoScope = useSelectionStore((s) => s.setPseudoScope);
  const setHoverNodeId = useSelectionStore((s) => s.setHoverNodeId);
  return (
    <StructurePanel
      pageState={pageState}
      currentPage={currentPage}
      layouts={scan.layouts}
      currentLayoutName={currentLayoutName}
      selectedId={selectedId}
      selectedIds={selectedIds}
      emptyNodeIds={emptyNodeIds}
      hiddenNodeIds={hiddenNodeIds}
      inertNodeIds={inertNodeIds}
      beforeIds={beforeIds}
      afterIds={afterIds}
      pseudoScope={pseudoScope}
      liveClassesById={liveClassesById}
      liveTagsById={liveTagsById}
      insertables={insertables}
      revealTick={revealTick}
      onSelect={(id, pseudo, shiftKey) => {
        if (shiftKey) {
          useSelectionStore.getState().toggleSelectedId(id);
          return;
        }
        setSelectedId(id);
        if (pseudo) setPseudoScope(pseudo);
      }}
      onHoverNode={setHoverNodeId}
      onChangeLayout={applyLayout}
      onDropComponent={addComponent}
      onMoveNode={moveNode}
      onRemoveNode={removeNode}
      onSetHidden={(nodeId, hidden) => setNodesHidden([nodeId], hidden)}
      onCopyNode={copyNode}
      onDuplicateNode={duplicateNode}
      onConvertNode={convertNode}
      onUnlinkNode={unlinkNode}
      canUnlinkNode={canUnlinkNode}
      canConvertNode={canConvertNode}
      onPasteNode={pasteNode}
      hasClipboard={hasClipboard}
      onMoveToClass={(nodeId, className) => { void moveToClass(nodeId, className); }}
      onChangeTag={changeElementTag}
      onOpenComponent={openComponentAtNode}
      onSetComment={setNodeComment}
      onRawChange={setRawSource}
      onInsertFromStructure={insertFromStructure}
      onOpenInsertSearch={openStructureInsertSearch}
    />
  );
}

ManagerBodyRegistry.register({
  id: STRUCTURE_TAB,
  dataTour: 'structure-panel',
  render: () => <StructureBody />,
});
