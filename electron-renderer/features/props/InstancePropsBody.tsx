// consumer: shared instance-props body used by inspector settings and props tabs
import PropsPanel from './PropsPanel.tsx';
import { useEditorPanel } from '../../app/editorPanelContext.tsx';
import { asBindCtx } from '../../app/panelAdapters.ts';
import {
  usePageStore,
  filePathOf,
  selectScan,
  selectProject,
  selectProjectClasses,
  selectCurrentPage,
  selectEditStack,
} from '../../client/page/usePageStore.ts';
import {
  useSelectionStore,
  selectAnchorId,
  selectClassFocus,
  selectContentFocus,
} from '../../client/selection/useSelectionStore.ts';
export function InstancePropsBody({ mode }: { mode: 'all' | 'settings' | 'props' }) {
  const scan = usePageStore(selectScan);
  const project = usePageStore(selectProject);
  const projectClasses = usePageStore(selectProjectClasses);
  const currentPage = usePageStore(selectCurrentPage);
  const editStack = usePageStore(selectEditStack);
  const selectedId = useSelectionStore(selectAnchorId);
  const classFocus = useSelectionStore(selectClassFocus);
  const contentFocus = useSelectionStore(selectContentFocus);
  const {
    selectedNode,
    currentLayoutName,
    applyLayout,
    selectedSchema,
    slotOptions,
    nestedTrail,
    openNestedSchema,
    takesSlotText,
    loopContext,
    bindContext,
    linkContext,
    allowAttrs,
    label,
    setLabel,
    setProp,
    setProps,
    setAssetProp,
    renameProp,
    changeTag,
    tagOptions,
    setNodeText,
    setNodeContent,
    setNodeInline,
    openCodeDock,
    setExtraFrontmatter,
    frontmatterCode,
    openSymbolFile,
    toggleElseBranch,
  } = useEditorPanel();
  const loopBind = asBindCtx(loopContext);
  const bind = asBindCtx(bindContext);
  const filePath = editStack[editStack.length - 1]?.path || filePathOf(currentPage);
  return (
    <PropsPanel
      node={selectedNode}
      focusClass={classFocus}
      focusContent={contentFocus}
      mode={mode}
      isLayout={selectedId === 'layout'}
      layouts={scan.layouts}
      currentLayoutName={currentLayoutName}
      onChangeLayout={(name) => applyLayout(name)}
      schema={selectedSchema}
      takesSlotText={takesSlotText}
      linkContext={linkContext}
      projectClasses={projectClasses}
      allowAttrs={allowAttrs}
      onSetComment={(text) => {
        if (selectedId) setLabel(selectedId, text);
      }}
      onSetProp={(propName, value, immediate) => {
        if (selectedId) setProp(propName, value, immediate);
      }}
      onSetProps={(nodeId, patch) => setProps(nodeId, patch)}
      onSetAssetProp={(nodeId, propName, picked) => setAssetProp(nodeId, propName, picked)}
      onRenameProp={(oldName, newName) => {
        if (selectedId) renameProp(oldName, newName);
      }}
      onChangeTag={changeTag}
      tagOptions={tagOptions}
      onSetText={(value, renames) => setNodeText(value, renames)}
      onSetContent={(value) => setNodeContent(value)}
      onSetInline={setNodeInline}
      onOpenCode={openCodeDock}
      onSetFrontmatter={setExtraFrontmatter}
      frontmatterSource={frontmatterCode}
      onOpenSymbol={openSymbolFile}
      onToggleElse={(want) => {
        if (selectedId) toggleElseBranch(want);
      }}
      {...(mode === 'props' ? {} : { nestedTrail, onOpenNestedSchema: openNestedSchema })}
      {...(slotOptions ? { slotOptions } : {})}
      {...(loopBind ? { loopContext: loopBind } : {})}
      {...(bind ? { bindContext: bind } : {})}
      {...(label !== undefined ? { comment: label } : {})}
      {...(project?.path ? { projectPath: project.path } : {})}
      {...(filePath ? { filePath } : {})}
    />
  );
}
