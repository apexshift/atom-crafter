// consumer: compositor-local session + actions for Manager/inspector bodies (#700)
import { createContext, useContext, type ReactNode } from 'react';
import type { ComponentProps } from 'react';
import type { EditorPageState } from '../features/pages/usePageModel.ts';
import type { UndoCommand, UndoExtender } from '../../engine/page/history.ts';
import type { MoveTarget, Node, PageModel, PropValue } from '../../engine/page/pageModel.ts';
import type { StructureInsertAnchor, StructureInsertWhere } from '../../engine/page/structureInsert.ts';
import type { SelectedNode } from '../../engine/page/node.ts';
import type { CreateFromSelection, PaletteComponent } from '../features/components/PalettePanel.tsx';
import type PalettePanel from '../features/components/PalettePanel.tsx';
import type { ScanPage, InjectedRoute } from '../features/pages/PagesPanel.tsx';
import type PagesPanel from '../features/pages/PagesPanel.tsx';
import type StructurePanel from '../features/structure/StructurePanel.tsx';
import type HistoryPanel from '../features/git/HistoryPanel.tsx';
import type AssetsPanel from '../features/assets/AssetsPanel.tsx';
import type { TagOption } from '../features/props/propNodeEditors.tsx';
import type { LinkFieldContext } from '../primitives/ui/LinkField.tsx';

type PagesProps = ComponentProps<typeof PagesPanel>;
type StructureProps = ComponentProps<typeof StructurePanel>;
type PaletteProps = ComponentProps<typeof PalettePanel>;
type HistoryProps = ComponentProps<typeof HistoryPanel>;
type AssetsProps = ComponentProps<typeof AssetsPanel>;

export type NestedTrail = {
  definitionLabel: string;
  instanceLabel: string;
} | null;

/** Compositor-owned values and a handful of actions. Store-owned data is read in bodies. */
export type EditorPanelContextValue = {
  showToast: (msg: string, kind?: string) => void;
  flushSave: () => Promise<void>;
  pathFor: (id: string | null | undefined) => string | null;
  setManagerView: (panel: 'manager' | 'inspector', view: string) => void;
  insertNamedComponent: (name: string) => void;
  insertFromStructure: (anchor: StructureInsertAnchor, where: StructureInsertWhere) => void;
  openStructureInsertSearch: (anchor: StructureInsertAnchor, where: StructureInsertWhere) => void;
  beginStructureDrag: () => void;
  openComponentAtNode: (name: string, nodeId: string) => void;
  openComponentFile: (name: string, filePath: string) => void;
  applyLayout: (layout: unknown) => void;
  selectPage: PagesProps['onSelect'];
  selectRoute: (route: InjectedRoute) => void;
  createPage: PagesProps['onCreate'];
  deletePage: PagesProps['onDelete'];
  movePageTo: PagesProps['onMovePage'];
  renamePageTo: PagesProps['onRenamePage'];
  createPageFolder: PagesProps['onCreateFolder'];
  renamePageFolder: PagesProps['onRenameFolder'];
  deletePageFolder: PagesProps['onDeleteFolder'];
  pageState: EditorPageState;
  emptyNodeIds: ReadonlySet<string> | null;
  liveClassesById: ReadonlyMap<string, string[]> | null;
  liveTagsById: ReadonlyMap<string, string> | null;
  hiddenNodeIds: ReadonlySet<string>;
  inertNodeIds: ReadonlySet<string>;
  beforeIds: ReadonlySet<string> | null;
  afterIds: ReadonlySet<string> | null;
  createFrom: CreateFromSelection | null;
  currentLayoutName: string;
  openFileSrcRel: string | null;
  definitionPath: string | null;
  nestedTrail: NestedTrail;
  openNestedSchema: () => void;
  selectsComponentOrLayout: boolean;
  moveNode: StructureProps['onMoveNode'];
  moveStructure: NonNullable<StructureProps['onMoveStructure']>;
  wrapInDiv: NonNullable<StructureProps['onWrapInDiv']>;
  unwrapDiv: NonNullable<StructureProps['onUnwrap']>;
  removeNode: StructureProps['onRemoveNode'];
  removeNodes: (ids: readonly string[]) => void;
  copyNode: StructureProps['onCopyNode'];
  duplicateNode: StructureProps['onDuplicateNode'];
  convertNode: StructureProps['onConvertNode'];
  unlinkNode: StructureProps['onUnlinkNode'];
  canConvertNode: NonNullable<StructureProps['canConvertNode']>;
  canUnlinkNode: NonNullable<StructureProps['canUnlinkNode']>;
  pasteNode: StructureProps['onPasteNode'];
  hasClipboard: () => boolean;
  setRawSource: StructureProps['onRawChange'];
  addComponent: StructureProps['onDropComponent'];
  historyTick: number;
  deleteComponent: NonNullable<PaletteProps['onDeleteComponent']>;
  moveComponent: NonNullable<PaletteProps['onMoveComponent']>;
  deleteComponentFolder: NonNullable<PaletteProps['onDeleteFolder']>;
  componentUsage: NonNullable<PaletteProps['onUsage']>;
  pageInstancesOf: NonNullable<PaletteProps['pageInstances']>;
  createComponentFromSelection: PaletteProps['onCreateComponent'];
  createBlankComponent: PaletteProps['onCreateBlankComponent'];
  createComponentFolder: NonNullable<PaletteProps['onCreateFolder']>;
  refreshGit: NonNullable<HistoryProps['onRefreshGit']>;
  previewCommit: NonNullable<HistoryProps['onPreviewCommit']>;
  exitCommitPreview: NonNullable<HistoryProps['onExitPreview']>;
  openHistoryFile: NonNullable<HistoryProps['onOpenFile']>;
  restoreHistoryFile: NonNullable<HistoryProps['onRestoreFile']>;
  restoreHistoryProject: NonNullable<HistoryProps['onRestoreProject']>;
  switchHistoryBranch: NonNullable<HistoryProps['onSwitchBranch']>;
  mergeHistoryBranch: NonNullable<HistoryProps['onMergeBranch']>;
  deleteHistoryBranch: NonNullable<HistoryProps['onDeleteBranch']>;
  openAssetFile: NonNullable<AssetsProps['onOpenFile']>;
  endAssetPick: NonNullable<AssetsProps['onPickCancel']>;
  pushCommand: (cmd: UndoCommand) => void;
  model: PageModel | null;
  selectedNode: SelectedNode | null;
  selectedSchema: { name: string; [key: string]: unknown }[];
  slotOptions: string[] | null;
  loopContext: unknown;
  bindContext: unknown;
  linkContext: LinkFieldContext;
  tagOptions: TagOption[];
  insertables: ReadonlyArray<{ name: string; slots?: string[]; hasRest?: boolean }>;
  frontmatterCode: string;
  comment: string | undefined;
  takesSlotText: boolean;
  allowAttrs: boolean;
  setProp: (propName: string, value: PropValue | undefined, immediate?: boolean) => void;
  setProps: (nodeId: string, patch: Record<string, PropValue | undefined>) => void;
  setAssetProp: (nodeId: string, propName: string, picked: unknown) => void;
  renameProp: (oldName: string, newName: string) => void;
  changeTag: (tag: string) => Promise<boolean>;
  changeElementTag: (nodeId: string, tag: string) => void;
  setComment: (text: string) => void;
  setNodeComment: (nodeId: string, text: string) => void;
  setNodeText: (value: string, renames?: { from: string; to: string }[]) => void;
  setNodeContent: (value: string) => void;
  setNodeInline: (kids: unknown[]) => void;
  setExtraFrontmatter: (code: string) => void;
  insertStyleBlock: () => void;
  toggleElseBranch: (want: boolean) => void;
  openCodeDock: () => void;
  openSymbolFile: (name: string) => void;
  addClassToNode: (nodeId: string, className: string, undo?: { nodeId?: string; label?: string; extendUndo?: UndoExtender }) => void;
  addClassToNodes: (nodeIds: readonly string[], className: string) => void;
  addOwnClasses: (
    edits: readonly { nodeId: string; className: string }[],
    undo?: { label?: string; extendUndo?: UndoExtender },
  ) => void;
  renameClass: (from: string, to: string) => Promise<boolean>;
  moveToClass: (nodeId: string, className: string) => Promise<void>;
  moveInlineToElementClass: (nodeId: string) => Promise<void>;
  setNodesHidden: (nodeIds: readonly string[], hidden: boolean) => void;
  writeStyleNode: (nodeId: string, css: string, immediate?: boolean) => boolean;
};

const EditorPanelContext = createContext<EditorPanelContextValue | null>(null);

export function EditorPanelProvider({
  value,
  children,
}: {
  value: EditorPanelContextValue;
  children: ReactNode;
}) {
  return (
    <EditorPanelContext.Provider value={value}>{children}</EditorPanelContext.Provider>
  );
}

export function useEditorPanel(): EditorPanelContextValue {
  const ctx = useContext(EditorPanelContext);
  if (!ctx) throw new Error('useEditorPanel used outside EditorPanelProvider');
  return ctx;
}

export type { ScanPage, PaletteComponent, MoveTarget };
