// consumer: Inspector body for the Style view
import React, { useCallback, useRef, useState } from 'react';
import StylePanel from './StylePanel.tsx';
import { InspectorBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { useEditorPanel } from '../../app/editorPanelContext.tsx';
import { asHostModel } from '../../app/panelAdapters.ts';
import { styleRepo } from '../../platform/styleRepo.ts';
import {
  appendCssImport,
  cssImportStatement,
  pageHasStyleSurface,
  stylesheetRel,
} from './lib/style-surface.ts';
import { ELEMENT_STYLESHEET_REL } from './lib/cascadeWrite.ts';
import { usePageStore, filePathOf, selectProject, selectProjectClasses, selectMarkupClasses, selectCurrentPage, selectEditStack, type ScanComponent } from '../../client/page/usePageStore.ts';
import { useCanvasStore, selectActiveBreakpoint, selectBreakpoints } from '../../client/canvas/useCanvasStore.ts';
import { useSelectionStore, selectAnchorId, selectSelectedIds } from '../../client/selection/useSelectionStore.ts';
import { findNodeById } from '../../../engine/page/pageModelQueries.ts';
import { hasProps, type SelectedNode } from '../../../engine/page/node.js';
import { usePanelViewHead } from '../../primitives/ui/Panel.tsx';
import { StyleHonestyLegend } from './StyleHonestyLegend.tsx';
import SegmentedControl from '../../primitives/ui/SegmentedControl.tsx';
import { ListIcon, CodeIcon } from '../../primitives/icons/index.ts';
import { useStyleViewStore, type StyleView } from './useStyleViewStore.ts';
import { renameClassWithPreview } from './classRenamePreview.tsx';

function refusedComponent(
  node: SelectedNode | null,
  components: readonly ScanComponent[],
  layouts: readonly ScanComponent[],
): { name: string; nodeId: string } | null {
  if (!node || node.kind !== 'component' || node.astroAsset || node.dynamicTag) return null;
  if (node.name === 'Image' || node.name === 'Picture') return null;
  const scanned = components.find((item) => item.name === node.name) ?? layouts.find((item) => item.name === node.name);
  if (scanned?.acceptsClass !== false) return null;
  return { name: node.name, nodeId: node.id };
}

const STYLE_VIEW_OPTIONS: { value: StyleView; label: React.ReactNode; ariaLabel: string; tooltip: string }[] = [
  { value: 'tokens', label: <ListIcon size={12} />, ariaLabel: 'Tokens', tooltip: 'Tokens' },
  { value: 'css', label: <CodeIcon size={12} />, ariaLabel: 'CSS', tooltip: 'CSS' },
];

function StyleBody() {
  const project = usePageStore(selectProject);
  const components = usePageStore((s) => s.scan.components);
  const layouts = usePageStore((s) => s.scan.layouts);
  const projectClasses = usePageStore(selectProjectClasses);
  const markupClasses = usePageStore(selectMarkupClasses);
  const currentPage = usePageStore(selectCurrentPage);
  const editStack = usePageStore(selectEditStack);
  const activeBreakpoint = useCanvasStore(selectActiveBreakpoint);
  const breakpoints = useCanvasStore(selectBreakpoints);
  const selectedId = useSelectionStore(selectAnchorId);
  const selectedIds = useSelectionStore(selectSelectedIds);
  const setSelectedId = useSelectionStore((s) => s.setSelectedId);
  const {
    model,
    selectedNode,
    pathFor,
    writeStyleNode,
    pushCommand,
    openComponentAtNode,
    addClassToNode,
    addClassToNodes,
    addOwnClasses,
    renameClass,
    moveToClass,
    flushSave,
    setNodesHidden,
    historyTick,
    setExtraFrontmatter,
    insertStyleBlock,
    showToast,
  } = useEditorPanel();
  const setSpacingHover = useCanvasStore((s) => s.setSpacingHover);
  const hasStyleSurface = model ? pageHasStyleSurface(model) : true;
  const creatingSheet = useRef(false);
  const openPath = editStack[editStack.length - 1]?.path || filePathOf(currentPage);
  const fromRel = project?.path && openPath?.startsWith(project.path)
    ? openPath.slice(project.path.length).replace(/^[/\\]/, '')
    : '';

  const ensureElementImport = useCallback(() => {
    if (!model) return;
    const statement = cssImportStatement(fromRel, ELEMENT_STYLESHEET_REL);
    const current = model.extraFrontmatter ?? '';
    if (current.includes(statement)) return;
    setExtraFrontmatter(appendCssImport(current, statement));
  }, [fromRel, model, setExtraFrontmatter]);

  const createStylesheet = useCallback(async () => {
    const root = project?.path;
    if (!root || !openPath || !model || creatingSheet.current) return;
    creatingSheet.current = true;
    try {
      const listed = await styleRepo.listFiles(root);
      if (!listed.ok) {
        showToast('Could not create the stylesheet.', 'error');
        return;
      }
      const rels = (listed.value?.files ?? []).map((file) => file.rel ?? '');
      const cssRel = stylesheetRel(rels);
      const wrote = await styleRepo.writeFile({ filePath: `${root}/${cssRel}`, css: '', baseDigest: null });
      if (!wrote.ok || !wrote.value.ok) {
        showToast('Could not create the stylesheet.', 'error');
        return;
      }
      setExtraFrontmatter(appendCssImport(
        model.extraFrontmatter ?? '',
        cssImportStatement(fromRel, cssRel),
      ));
    } finally {
      creatingSheet.current = false;
    }
  }, [fromRel, model, openPath, project?.path, setExtraFrontmatter, showToast]);

  const [signalsOpen, setSignalsOpen] = useState(false);
  const toggleSignals = useCallback(() => setSignalsOpen((v) => !v), []);
  const { view, requestView } = useStyleViewStore();
  usePanelViewHead(
    <h2>Style</h2>,
    <StyleHonestyLegend open={signalsOpen} onToggle={toggleSignals} />,
    <div className="style-view-foot">
      <SegmentedControl
        ariaLabel="Style view"
        value={view}
        options={STYLE_VIEW_OPTIONS}
        onChange={(next) => requestView?.(next)}
        disabled={!requestView}
      />
    </div>,
  );

  return (
    <StylePanel
      data-tour="style-panel"
      project={project}
      model={asHostModel(model) ?? null}
      node={selectedNode}
      selectedCount={selectedIds.filter((id) => {
        const found = model ? findNodeById(model.nodes, id) : null
        return found?.kind === 'element'
      }).length}
      selectionHidden={selectedIds.length > 1 && (() => {
        const capable = selectedIds.flatMap((id) => {
          const node = model ? findNodeById(model.nodes, id) : null;
          return node && hasProps(node) ? [node] : [];
        });
        return capable.length > 0 && capable.every((node) => node.props?.hidden?.type === 'bare');
      })()}
      onSetHidden={(hidden) => setNodesHidden(selectedIds, hidden)}
      activeBreakpoint={activeBreakpoint}
      breakpoints={breakpoints}
      onWriteStyleNode={writeStyleNode}
      onSelectNode={(id) => setSelectedId(id)}
      onRecordUndo={pushCommand}
      onAddClass={(name, undo) => {
        const id = undo?.nodeId ?? selectedId;
        if (!id) return;
        if (!undo?.nodeId && selectedIds.length > 1) addClassToNodes(selectedIds, name);
        else addClassToNode(id, name, undo);
      }}
      onAddOwnClasses={addOwnClasses}
      onRenameClass={(from, to) => renameClassWithPreview({ flushSave, renameClass, showToast }, from, to)}
      onMoveToClass={moveToClass}
      onSpacingHover={setSpacingHover}
      pathOf={(id) => pathFor(id)}
      projectClasses={projectClasses}
      markupClasses={markupClasses}
      historyTick={historyTick}
      openFilePath={openPath}
      hasStyleSurface={hasStyleSurface}
      onCreateStylesheet={() => { void createStylesheet(); }}
      onCreateStyleBlock={insertStyleBlock}
      onEnsureElementImport={ensureElementImport}
      classRefused={selectedIds.length === 1 ? refusedComponent(selectedNode, components, layouts) : null}
      onOpenComponent={openComponentAtNode}
    />
  );
}

InspectorBodyRegistry.register({
  id: 'style',
  title: <h2>Style</h2>,
  dataTour: 'inspector-pane',
  render: () => <StyleBody />,
});
