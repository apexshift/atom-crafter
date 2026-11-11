// consumer: Inspector body for the Style view
import { useCallback, useState } from 'react';
import StylePanel from '../StylePanel.tsx';
import { InspectorBodyRegistry } from '../PanelBodyRegistry.ts';
import { useEditorPanel } from '../editorPanelContext.tsx';
import { asHostModel } from '../panelAdapters.ts';
import { usePageStore, filePathOf, selectProject, selectProjectClasses, selectCurrentPage, selectEditStack } from '../../page/usePageStore.ts';
import { useCanvasStore, selectActiveBreakpoint, selectBreakpoints } from '../../canvas/useCanvasStore.ts';
import { useSelectionStore, selectSelectedId } from '../../selection/useSelectionStore.ts';
import { usePanelViewHead } from '../../ui/Panel.tsx';
import { StyleHonestyLegend } from '../../style-panel/StyleHonestyLegend.tsx';

function StyleBody() {
  const project = usePageStore(selectProject);
  const projectClasses = usePageStore(selectProjectClasses);
  const currentPage = usePageStore(selectCurrentPage);
  const editStack = usePageStore(selectEditStack);
  const activeBreakpoint = useCanvasStore(selectActiveBreakpoint);
  const breakpoints = useCanvasStore(selectBreakpoints);
  const selectedId = useSelectionStore(selectSelectedId);
  const setSelectedId = useSelectionStore((s) => s.setSelectedId);
  const {
    model,
    selectedNode,
    pathFor,
    writeStyleNode,
    pushCommand,
    addClassToNode,
    historyTick,
  } = useEditorPanel();
  const setSpacingHover = useCanvasStore((s) => s.setSpacingHover);

  const [signalsOpen, setSignalsOpen] = useState(false);
  const toggleSignals = useCallback(() => setSignalsOpen((v) => !v), []);
  // Title-header action: Signals drop-down belongs next to “Style”, not in the
  // context switchers row (#800 / #803 placement).
  usePanelViewHead(
    <h2>Style</h2>,
    <StyleHonestyLegend open={signalsOpen} onToggle={toggleSignals} />,
  );

  return (
    <StylePanel
      data-tour="style-panel"
      project={project}
      model={asHostModel(model) ?? null}
      node={selectedNode}
      activeBreakpoint={activeBreakpoint}
      breakpoints={breakpoints}
      onWriteStyleNode={writeStyleNode}
      onSelectNode={(id) => setSelectedId(id)}
      onRecordUndo={pushCommand}
      onAddClass={(name) => {
        if (selectedId) addClassToNode(selectedId, name);
      }}
      onSpacingHover={setSpacingHover}
      pathOf={(id) => pathFor(id)}
      projectClasses={projectClasses}
      historyTick={historyTick}
      openFilePath={editStack[editStack.length - 1]?.path || filePathOf(currentPage)}
    />
  );
}

InspectorBodyRegistry.register({
  id: 'style',
  title: <h2>Style</h2>,
  dataTour: 'inspector-pane',
  render: () => <StyleBody />,
});
