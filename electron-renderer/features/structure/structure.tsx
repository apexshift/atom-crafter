// consumer: Manager body for the Structure view
import StructurePanel from './StructurePanel.tsx';
import { ManagerBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { STRUCTURE_TAB } from '../../primitives/ui/managerViewIds.ts';
import { useEditorPanel } from '../../app/editorPanelContext.tsx';
import { usePageStore, selectScan, selectCurrentPage } from '../../client/page/usePageStore.ts';
import { useClassRuleIndex } from './useClassRuleIndex.ts';
import { useSelectionStore, selectPseudoScope, selectAnchorId, selectSelectedIds, selectRevealTick } from '../../client/selection/useSelectionStore.ts';
import { useCanvasStore, selectCanvasHiddenIds } from '../../client/canvas/useCanvasStore.ts';
import { idsForWrap } from '../../../engine/page/structureWrap.ts';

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
    moveStructure,
    wrapInDiv,
    unwrapDiv,
    removeNode,
    removeNodes,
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
    moveInlineToElementClass,
    changeElementTag,
    openComponentAtNode,
    setNodeComment,
    setRawSource,
  } = useEditorPanel();
  const canvasHiddenIds = useCanvasStore(selectCanvasHiddenIds);
  const classesWithRules = useClassRuleIndex();
  const hideOnCanvas = useCanvasStore((s) => s.hideOnCanvas);
  const showOnCanvas = useCanvasStore((s) => s.showOnCanvas);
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
      canvasHiddenIds={canvasHiddenIds}
      inertNodeIds={inertNodeIds}
      beforeIds={beforeIds}
      afterIds={afterIds}
      pseudoScope={pseudoScope}
      liveClassesById={liveClassesById}
      liveTagsById={liveTagsById}
      insertables={insertables}
      classesWithRules={classesWithRules}
      revealTick={revealTick}
      onSelect={(id, pseudo, mods) => {
        const store = useSelectionStore.getState();
        if (mods?.rangeIds) {
          store.setRangeSelection(mods.rangeIds);
          if (pseudo) store.setPseudoScope(pseudo);
          return;
        }
        if (mods?.metaKey) {
          store.toggleSelectedId(id);
          if (pseudo) store.setPseudoScope(pseudo);
          return;
        }
        setSelectedId(id);
        if (pseudo) setPseudoScope(pseudo);
      }}
      onHoverNode={setHoverNodeId}
      onChangeLayout={applyLayout}
      onDropComponent={addComponent}
      onMoveNode={moveNode}
      onMoveStructure={moveStructure}
      onWrapInDiv={wrapInDiv}
      onUnwrap={unwrapDiv}
      onRemoveNode={(nodeId) => {
        const ids = idsForWrap(selectedIds, nodeId);
        if (ids.length > 1) removeNodes(ids);
        else removeNode(nodeId);
      }}
      onSetHidden={(nodeId, hidden) => setNodesHidden(idsForWrap(selectedIds, nodeId), hidden)}
      onHideOnCanvas={(nodeId) => hideOnCanvas(idsForWrap(selectedIds, nodeId))}
      onShowOnCanvas={(nodeId) => showOnCanvas([nodeId])}
      onCopyNode={copyNode}
      onDuplicateNode={duplicateNode}
      onConvertNode={convertNode}
      onUnlinkNode={unlinkNode}
      canUnlinkNode={canUnlinkNode}
      canConvertNode={canConvertNode}
      onPasteNode={pasteNode}
      hasClipboard={hasClipboard}
      onMoveToClass={(nodeId, className) => { void moveToClass(nodeId, className); }}
      onMoveInlineToElementClass={(nodeId) => { void moveInlineToElementClass(nodeId); }}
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
