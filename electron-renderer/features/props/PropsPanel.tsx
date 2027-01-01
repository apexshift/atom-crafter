import './PropsPanel.css';
import React, { useRef, useState } from 'react';
import { useExternalSync, useLoad } from '../../framework';
import { VOID_TAGS } from '../../../engine/schema/elementSchemas.js';
import { elementIcon } from '../../primitives/icons/index.ts';
import AutoTextarea from '../../primitives/ui/AutoTextarea.jsx';
import { clickNote } from '../../primitives/ui/sound.js';
import { SoundHere } from '../../primitives/ui/soundScope.jsx';
import ExprInput from '../../primitives/ui/ExprInput.jsx';
import RichContent from '../../primitives/ui/RichContent.jsx';
import { isInlineOnly } from '../../../engine/page/inlineContent.ts';
import { scopeChips, scopeCompletions } from '../../../engine/page/dataSuggest.js';
import { ipc } from '../../platform/ipc';
import { assetRepo } from '../../platform/assetRepo';
import {
  BindField,
  BindHandle,
  ConditionField,
  FieldDataPicker,
  type BindCtx,
  type DataCtx,
  type PropValue,
} from './propBindings.tsx';
import { AttributesSection, editableAttrs, type AttrValue } from './propAttributes.tsx';
import type { Node, SelectedNode, TagNode, TextNode } from '../../../engine/page/node.ts';
import { assetImportOf, PropField, type FieldSpec } from './PropField.tsx';
import { MapEditor, TagField, type TagOption } from './propNodeEditors.tsx';
import type { LinkFieldContext } from '../../primitives/ui/LinkField.jsx';
// Re-exported: tests import BindField directly from this module.
export { BindField };
import { usePanelViewHead } from '../../primitives/ui/Panel.tsx';
import {
  ResetIcon,
  FieldNumberIcon,
  ComponentPropertiesIcon,
  VariableTextSizeIcon,
  ElementComponentIcon,
  astroAssetIcon,
  FieldSwitchIcon,
  SlotIcon,
  CommentIcon,
  CodeIcon,
  ChevronDownIcon,
  PlusIcon,
  TrashIcon,
  BracesIcon,
  ChevronRightIcon,
  TagIcon,
  ImgIcon,
  LayoutIcon,
  BranchIcon,
  CornerIcon,
  RepeatIcon,
  TextIcon,
  PencilIcon,
  CloseIcon,
} from '../../primitives/icons/index.ts';

// Edits the props of the selected node. Fields come from the component's
// prop schema (interface Props / Astro.props destructure), plus any props
// already set on the node that aren't in the schema.
// A click anywhere in a <label onClick={noLabelActivation}> is forwarded to the first control inside it.
// These labels hold no field — the input is their sibling — but they do hold
// the bind dot and the `{}` toggle, so a press on the empty space beside a
// prop's name, or on the name itself, was silently pressing a button. On a
// field showing an expression that button means "use the control instead",
// which drops a value no control can hold: clicking next to the label cleared
// the prop. The label has nothing to activate, so it activates nothing.
//
// The Attributes row below solves the same problem by not being a <label onClick={noLabelActivation}> at
// all; these keep the tag, since the panel's styling hangs off it.
const noLabelActivation = (event: React.MouseEvent) => event.preventDefault();

// One branch of a discriminated union among a component's props (`variant`
// pinning `sizes` to certain values, `href` forbidding `type`, etc.) — as
// astroParser.js's schema extraction hands it over.
interface UnionBranch {
  pins: Record<string, string[]>;
  forbids: string[];
  defaults?: Record<string, unknown>;
  rules?: Record<string, { prop: string; is: string; then: unknown; otherwise: unknown }>;
}
interface UnionSpec {
  names: string[];
  branches: UnionBranch[];
}
interface SchemaField extends FieldSpec {
  unions?: UnionSpec[];
}

interface LayoutOption {
  name: string;
  [key: string]: unknown;
}

// Whether the Settings group is open, remembered across selections. See where it
// is read, below.
let settingsGroupOpen = false;

function propsNodeTitle(
  node: SelectedNode,
  isLayout: boolean | undefined,
  currentLayoutName: string | undefined,
): React.ReactNode {
  if (node.kind === 'frontmatter') {
    return <span className="props-node-title" data-kind={node.kind}><CodeIcon size={12} />Frontmatter</span>;
  }
  if (node.kind === 'expr') {
    return <span className="props-node-title" data-kind={node.kind}><CodeIcon size={12} />Expression</span>;
  }
  if (node.kind === 'raw-line') {
    const isDoctype = /^<!doctype/i.test(node.value || '');
    return <span className="props-node-title" data-kind={node.kind}><CodeIcon size={12} />{isDoctype ? 'Doctype' : 'Source line'}</span>;
  }
  if (node.kind === 'map') {
    return <span className="props-node-title" data-kind={node.kind}><RepeatIcon size={12} />Loop</span>;
  }
  if (node.kind === 'cond') {
    return <span className="props-node-title" data-kind={node.kind}><BranchIcon size={12} />Condition</span>;
  }
  if (node.kind === 'branch') {
    const isElse = node.name === 'else';
    return <span className="props-node-title" data-kind={node.kind}><CornerIcon size={12} />{isElse ? 'else' : 'then'}</span>;
  }
  if (node.kind === 'comment') {
    return <span className="props-node-title" data-kind={node.kind}><CommentIcon size={12} />Comment</span>;
  }
  if (node.kind === 'raw') {
    return <span className="props-node-title" data-kind={node.kind}><CodeIcon size={12} />{`<${node.name}>`}</span>;
  }
  if (node.kind === 'text') {
    return <span className="props-node-title" data-kind={node.kind}><TextIcon size={12} />Text</span>;
  }
  if (node.kind === 'chunk-group') {
    return <span className="props-node-title" data-kind={node.kind}><ElementComponentIcon size={14} />{node.name}</span>;
  }
  return (
    <span className="props-node-title" data-kind={node.kind}>
      {node.kind === 'element' ? (
        elementIcon(node.name || '')
      ) : node.astroAsset ? (
        astroAssetIcon(node.name || '', 12)
      ) : (
        <ElementComponentIcon size={14} />
      )}
      {isLayout ? currentLayoutName || node.name : node.name}
    </span>
  );
}

export default function PropsPanel({
  node,
  /** Bumped by ⌘Enter — open Settings and focus the class field. */
  focusClass,
  /** Bumped by a canvas double-click on text — focus the Content field. */
  focusContent,
  isLayout,
  layouts,
  currentLayoutName,
  onChangeLayout,
  schema,
  slotOptions,
  takesSlotText,
  tagOptions,
  projectClasses,
  allowAttrs,
  comment,
  onSetComment,
  loopContext,
  /** loopContext plus what the app can see of the data itself — the entry on
      the canvas, this file's declared props. Feeds the binding picker. */
  bindContext,
  linkContext,
  onSetProp,
  onSetProps,
  onSetAssetProp,
  onRenameProp,
  onChangeTag,
  onSetText,
  onSetContent,
  onSetInline,
  onOpenCode,
  onSetFrontmatter,
  frontmatterSource,
  onOpenSymbol,
  onToggleElse,
  projectPath,
  filePath,
  mode = 'all' as const,
  nestedTrail = null,
  onOpenNestedSchema,
}: {
  node: SelectedNode | null | undefined;
  focusClass?: unknown;
  focusContent?: unknown;
  isLayout?: boolean;
  layouts?: LayoutOption[];
  currentLayoutName?: string;
  onChangeLayout?: (name: string) => void;
  schema: SchemaField[];
  slotOptions?: string[];
  takesSlotText?: boolean;
  tagOptions?: TagOption[];
  projectClasses?: string[];
  allowAttrs?: boolean;
  comment?: string;
  onSetComment?: (text: string) => void;
  loopContext?: BindCtx;
  bindContext?: BindCtx;
  linkContext?: LinkFieldContext;
  onSetProp: (name: string, value: AttrValue | undefined, commit?: boolean) => void;
  onSetProps?: (id: string, patch: Record<string, AttrValue | undefined>) => void;
  onSetAssetProp?: (id: string, name: string, picked: unknown) => void;
  onRenameProp: (oldName: string, newName: string) => void;
  onChangeTag?: (name: string) => boolean | undefined | Promise<boolean | undefined>;
  onSetText: (text: string, renames?: { from: string; to: string }[]) => void;
  onSetContent: (text: string) => void;
  onSetInline: (next: Node[]) => void;
  onOpenCode: () => void;
  onSetFrontmatter?: (code: string) => void;
  frontmatterSource?: string;
  onOpenSymbol?: (name: string) => void;
  onToggleElse?: (hasElse: boolean) => void;
  projectPath?: string;
  filePath?: string;
  /** 'all': show both schema props and Settings group (default).
   *  'settings': suppress schema props — used by the Settings tab.
   *  'props': suppress the Settings group — used by the Props tab. */
  mode?: 'all' | 'props' | 'settings';
  /** When editing a nested definition, trail + CTA sit above the scroll body. */
  nestedTrail?: { definitionLabel: string; instanceLabel: string } | null;
  onOpenNestedSchema?: () => void;
}) {
  // What an expression field here can name — this file's props, its frontmatter
  // values, the item of any loop around the selection. Offered as you type, so a
  // name doesn't have to be remembered (or spelled right) to be used.
  const scope = scopeCompletions(bindContext || loopContext || {});
  // The same names, as a set: what an expression field draws as purple chips.
  const scopeNames = new Set(scope.map((c) => c.label.split('.')[0]));
  const chipsInScope = (text: string) => scopeChips(text, scopeNames);

  // Where the data a field points at can be edited: declarations in this
  // file's frontmatter, imports (which live in another file), and the two ways
  // of getting at them.
  const buildDataCtx = () => ({
    frontmatter: loopContext?.frontmatter || '',
    imports: frontmatterSource || '',
    onSetFrontmatter,
    onOpenSymbol,
  });

  usePanelViewHead(node ? propsNodeTitle(node, isLayout, currentLayoutName) : undefined);

  const nestedChrome =
    nestedTrail && onOpenNestedSchema ? (
      <div className="settings-nested-chrome">
        <div className="settings-nested-trail" aria-label="Definition and instance">
          <span className="settings-nested-def">{nestedTrail.definitionLabel}</span>
          <span className="settings-nested-sep" aria-hidden="true">
            ›
          </span>
          <span className="settings-nested-inst">{nestedTrail.instanceLabel} instance</span>
        </div>
        <button
          type="button"
          className="settings-open-schema"
          onClick={() => {
            clickNote();
            onOpenNestedSchema();
          }}
        >
          Open {nestedTrail.instanceLabel} Component Props
        </button>
      </div>
    ) : null;

  const viewBody = (body: React.ReactNode) => (
    <>
      {nestedChrome}
      <div className="panel__body__view">{body}</div>
    </>
  );

  if (!node) {
    return viewBody(
      <div className="props-empty">Select a component to edit its props.</div>,
    );
  }

  // The page frontmatter (imports, consts, data) opens in the code dock.
  if (node.kind === 'frontmatter') {
    return viewBody(
      <div className="props-field" style={{ marginTop: 4 }}>
        <button className="primary" style={{ width: '100%' }} onClick={onOpenCode}>
          <CodeIcon size={13} /> Edit code
        </button>
        <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 8, lineHeight: 1.5 }}>
          Imports, constants, and data for this page. Opens the Frontmatter
          pane in the code dock.
        </div>
      </div>,
    );
  }

  // Expression nodes ({items.map(...)}) get a raw code editor.
  if (node.kind === 'expr') {
    return viewBody(
      <div className="props-field" style={{ marginTop: 8 }}>
        <label onClick={noLabelActivation}>
          <span className="prop-label">Code</span>
        </label>
        <ExprInput
          key={node.id}
          value={node.value || ''}
          syncValue={node.value || ''}
          completions={scope}
          onCommit={(v) => v !== node.value && onSetText(v)}
        />
      </div>,
    );
  }

  // A literal line of source — in practice the doctype. It isn't an element,
  // so it has no tag and no props; without this it fell through to the
  // component render and claimed to "declare no props".
  if (node.kind === 'raw-line') {
    const isDoctype = /^<!doctype/i.test(node.value || '');
    return viewBody(
      <div className="props-field" style={{ marginTop: 8 }}>
        <label onClick={noLabelActivation}>
          <span className="prop-label">
            <CodeIcon size={12} className="prop-label-icon" />
            Line
          </span>
        </label>
        <AutoTextarea
          key={node.id}
          minRows={1}
          value={node.value || ''}
          spellCheck={false}
          style={{ fontFamily: 'var(--font-family-mono)' }}
          onChange={(e) => onSetText(e.target.value)}
        />
        <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 6, lineHeight: 1.5 }}>
          {isDoctype
            ? 'Written out verbatim at the top of the page. Not an element — it has no tag or attributes.'
            : 'Written out verbatim, exactly as typed.'}
        </div>
      </div>,
    );
  }

  // Map/loop nodes: friendly Data/Item/Index fields when the head fits the
  // simple `data.map((item[, index]) => (` shape; raw code otherwise.
  if (node.kind === 'map') {
    return viewBody(
      <MapEditor
        key={node.id}
        node={{ head: node.head || '' }}
        loopContext={loopContext}
        bindCtx={bindContext || loopContext}
        dataCtx={buildDataCtx()}
        onSetText={onSetText}
      />,
    );
  }

  // Conditions: the test is the whole node, and it's JavaScript.
  if (node.kind === 'cond') {
    const hasElse = (node.children || []).length > 1;
    return viewBody(
      <>
        <div className="props-field" style={{ marginTop: 8 }}>
          <label onClick={noLabelActivation}>
            <span className="prop-label">
              <BranchIcon size={12} className="prop-label-icon" />
              Show when
            </span>
          </label>
          <ConditionField
            key={node.id}
            test={node.test || ''}
            scope={scope}
            chipsOf={chipsInScope}
            bindCtx={bindContext || loopContext || {}}
            onSetText={onSetText}
          />
          <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 8, lineHeight: 1.5 }}>
            True renders <strong>then</strong>
            {hasElse ? (
              <>
                , false renders <strong>else</strong>.
              </>
            ) : (
              '; nothing renders otherwise.'
            )}{' '}
            Drop elements into either branch in the structure.
          </div>
        </div>
        {onToggleElse && (
          <div className="props-field">
            <button style={{ width: '100%' }} onClick={() => onToggleElse(!hasElse)}>
              {hasElse ? 'Remove else branch' : 'Add else branch'}
            </button>
          </div>
        )}
      </>,
    );
  }

  // One side of a condition — nothing to configure, but saying which side it
  // is beats an empty panel.
  if (node.kind === 'branch') {
    const isElse = node.name === 'else';
    return viewBody(
      <div className="props-empty">
        {isElse
          ? 'Rendered when the condition is false.'
          : 'Rendered when the condition is true.'}
      </div>,
    );
  }

  // Comment nodes get a single text editor.
  if (node.kind === 'comment') {
    return viewBody(
      <div className="props-field" style={{ marginTop: 8 }}>
        <label onClick={noLabelActivation}>
          <span className="prop-label">
            <CommentIcon size={12} className="prop-label-icon" />
            Comment
          </span>
        </label>
        <AutoTextarea
          minRows={3}
          value={node.value || ''}
          onChange={(e) => onSetText(e.target.value)}
        />
      </div>,
    );
  }

  // <style>/<script> nodes get their content in a CodeMirror editor, with
  // their attributes editable above it — the same section an element gets.
  //
  // These tags carry the attributes that decide what they DO: `is:global` and
  // `define:vars` on a style, `is:inline`, `type` and `src` on a script. The
  // panel could show the ones already written but had no way to add one, so
  // the only route to a global stylesheet was to go and type the attribute
  // into the file by hand — in an app whose whole point is not having to.
  if (node.kind === 'raw') {
    const language = node.name === 'style' ? 'css' : 'javascript';
    const props = editableAttrs(node.props);
    return viewBody(
      <>
        <div style={{ flexShrink: 0 }}>
          {/* `class` is not filtered out the way it is for an element: an
              element keeps a dedicated class field (the selector well drives
              its styling), and these have no such field — so here it is an
              attribute like any other, and adding one is how you get it. */}
          <AttributesSection
            node={{ id: node.id, props }}
            names={Object.keys(props)}
            projectPath={projectPath}
            bindCtx={bindContext || loopContext || {}}
            onSetProp={onSetProp}
            onSetProps={onSetProps}
            onRenameProp={onRenameProp}
          />
        </div>
        {(node.name === 'style' || node.name === 'script') && (
          <div className="props-field" style={{ marginTop: 4 }}>
            <button className="primary" style={{ width: '100%' }} onClick={onOpenCode}>
              <CodeIcon size={13} /> Edit code
            </button>
            <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 8, lineHeight: 1.5 }}>
              Opens the {language === 'css' ? 'CSS' : 'JavaScript'} pane in the
              code dock.
            </div>
          </div>
        )}
      </>,
    );
  }

  // Text nodes get a single content editor.
  if (node.kind === 'text') {
    return viewBody(
      <div className="props-field" style={{ marginTop: 8 }}>
        <label onClick={noLabelActivation}>
          <span className="prop-label">
            <VariableTextSizeIcon size={12} className="prop-label-icon" />
            Content
          </span>
        </label>
        <AutoTextarea
          minRows={3}
          value={node.value || ''}
          onChange={(e) => onSetText(e.target.value)}
        />
      </div>,
    );
  }

  // A chunk aggregate's members are read-only here: each is its own file's
  // content, inlined. It has a name and children but no attributes to edit.
  if (node.kind === 'chunk-group') {
    return viewBody(
      <div className="props-empty">Joined from {node.chunkFile}. Edit it in its own file.</div>,
    );
  }

  return (
    <>
      {nestedChrome}
      <PropsPanelHostFields
        key={node.id}
        node={node}
        focusClass={focusClass}
        focusContent={focusContent}
        isLayout={isLayout}
        layouts={layouts}
        currentLayoutName={currentLayoutName}
        onChangeLayout={onChangeLayout}
        schema={schema}
        slotOptions={slotOptions}
        takesSlotText={takesSlotText}
        tagOptions={tagOptions}
        projectClasses={projectClasses}
        allowAttrs={allowAttrs}
        comment={comment}
        onSetComment={onSetComment}
        loopContext={loopContext}
        bindContext={bindContext}
        linkContext={linkContext}
        onSetProp={onSetProp}
        onSetProps={onSetProps}
        onSetAssetProp={onSetAssetProp}
        onRenameProp={onRenameProp}
        onChangeTag={onChangeTag}
        onSetText={onSetText}
        onSetContent={onSetContent}
        onSetInline={onSetInline}
        onOpenCode={onOpenCode}
        onSetFrontmatter={onSetFrontmatter}
        frontmatterSource={frontmatterSource}
        onOpenSymbol={onOpenSymbol}
        projectPath={projectPath}
        filePath={filePath}
        mode={mode}
      />
    </>
  );
}


/** Element/component inspector body. Owns hooks that must not sit behind
 *  PropsPanel's kind early-returns (always-mounted Panel views). */
function PropsPanelHostFields({
  node,
  focusClass,
  focusContent,
  isLayout,
  layouts,
  currentLayoutName,
  onChangeLayout,
  schema,
  slotOptions,
  takesSlotText,
  tagOptions,
  projectClasses,
  allowAttrs,
  comment,
  onSetComment,
  loopContext,
  bindContext,
  linkContext,
  onSetProp,
  onSetProps,
  onSetAssetProp,
  onRenameProp,
  onChangeTag,
  onSetText,
  onSetContent,
  onSetInline,
  onOpenCode,
  onSetFrontmatter,
  frontmatterSource,
  onOpenSymbol,
  projectPath,
  filePath,
  mode = 'all' as const,
}: {
  node: TagNode;
  focusClass?: unknown;
  focusContent?: unknown;
  isLayout?: boolean;
  layouts?: LayoutOption[];
  currentLayoutName?: string;
  onChangeLayout?: (name: string) => void;
  schema: SchemaField[];
  slotOptions?: string[];
  takesSlotText?: boolean;
  tagOptions?: TagOption[];
  projectClasses?: string[];
  allowAttrs?: boolean;
  comment?: string;
  onSetComment?: (text: string) => void;
  loopContext?: BindCtx;
  bindContext?: BindCtx;
  linkContext?: LinkFieldContext;
  onSetProp: (name: string, value: AttrValue | undefined, commit?: boolean) => void;
  onSetProps?: (id: string, patch: Record<string, AttrValue | undefined>) => void;
  onSetAssetProp?: (id: string, name: string, picked: unknown) => void;
  onRenameProp: (oldName: string, newName: string) => void;
  onChangeTag?: (name: string) => boolean | undefined | Promise<boolean | undefined>;
  onSetText: (text: string, renames?: { from: string; to: string }[]) => void;
  onSetContent: (text: string) => void;
  onSetInline: (next: Node[]) => void;
  onOpenCode: () => void;
  onSetFrontmatter?: (code: string) => void;
  frontmatterSource?: string;
  onOpenSymbol?: (name: string) => void;
  projectPath?: string;
  filePath?: string;
  mode?: 'all' | 'props' | 'settings';
}) {
  // Spreads dropped: every field below edits a named value.
  const props = editableAttrs(node.props);
  const showElementSchema = node.kind === 'element' || mode !== 'settings';
  const hideLooseProps = mode === 'settings';
  const hideSettings = mode === 'props';
  const scope = scopeCompletions(bindContext || loopContext || {});
  const scopeNames = new Set(scope.map((c) => c.label.split('.')[0]));
  const chipsInScope = (text: string) => scopeChips(text, scopeNames);
  const buildDataCtx = () => ({
    frontmatter: loopContext?.frontmatter || '',
    imports: frontmatterSource || '',
    onSetFrontmatter,
    onOpenSymbol,
  });
  const propFieldValue = (v: AttrValue | undefined): PropValue | undefined =>
    v && v.type === 'bare' ? { type: 'expr', value: 'true' } : v;

  const schemaNames = new Set(schema.map((s: SchemaField) => s.name));

  // The slot field renders in one stable spot whether or not the attribute
  // is currently set — hover-previewing a value must not remount the field
  // (that would close the dropdown mid-hover).
  const showSlotField =
    Array.isArray(slotOptions) &&
    slotOptions.some((s) => s !== 'default') &&
    !schemaNames.has('slot');
  let extraProps = Object.keys(props).filter(
    (k) => !schemaNames.has(k) && !(showSlotField && k === 'slot')
  );
  // With a free-form Attributes section, unknown attrs live there instead of
  // as individual fields — except class and style, which keep dedicated ones.
  let attrNames: string[] = [];
  if (allowAttrs) {
    attrNames = extraProps.filter((k) => k !== 'class' && k !== 'style' && k !== 'slot');
    // `slot` is sorted last so a hand-written one lands where the picker's
    // does — directly above the comment — instead of in among the props.
    extraProps = extraProps
      .filter((k) => k === 'class' || k === 'slot')
      .sort((a, b) => (a === 'slot' ? 1 : b === 'slot' ? -1 : 0));
  }

  // Content field: shown when the children are inline-only (text plus simple
  // tags like <strong>/<em>), edited with the rich inline editor. An element
  // that's still empty — a just-inserted <h1> or <p> — has no inline children
  // to detect, so offer the editor there too; otherwise there'd be no way to
  // type its first words. Void tags can't hold content at all.
  // A component with a default <slot/> holds content exactly the way an
  // element does. Without this an empty one — everything the insert palette
  // adds, since a fresh instance is self-closing — has no Content field, and
  // so no way to be given its first words.
  const isEmpty = !Array.isArray(node.children) || node.children.length === 0;
  const canHoldText =
    (node.kind === 'element' && !VOID_TAGS.has(String(node.name).toLowerCase())) ||
    !!takesSlotText;
  const showContentField = isInlineOnly(node.children) || (isEmpty && canHoldText);
  // HTML lets a node hold text *and* elements — `<div>Intro<Button/></div>` is
  // ordinary markup — but the rich editor above only covers all-inline
  // children. Rather than leave the text unreachable from the node that owns
  // it, mixed children get a plain field over the loose text alone; the
  // element children it sits among are left exactly where they are.
  const looseText = !isEmpty && (node.children || []).find((c): c is TextNode => c.kind === 'text');
  const showLooseTextField = !showContentField && canHoldText && !isEmpty;
  // <slot> does take children, but they're the fallback Astro renders only
  // when the caller passes nothing — labelling it "Content" reads as if it
  // were what shows on the page.
  const isSlot = node.kind === 'element' && node.name === 'slot';

  // Where a prop's {expression} can be pointing, and how to write that source
  // back — lets an expression field edit the declaration behind it.
  const dataCtx = buildDataCtx();

  // Astro's <Image> (and any component that forwards to it) rejects a public/
  // path with no width and height — "MissingImageDimension" takes the page
  // down. The picker already knows the size it just showed, so an image pick
  // fills those in when the component has them. One edit, one undo.
  // The size of the image currently in `src`. width/height fall back to it
  // when unset, so it is what those fields should show as their placeholder.
  const [srcDims, setSrcDims] = useState<{ w?: number; h?: number } | null>(null);
  const nodeId = node?.id;
  const [seenNodeId, setSeenNodeId] = useState(nodeId);
  if (seenNodeId !== nodeId) {
    setSeenNodeId(nodeId);
    setSrcDims(null);
  }

  // …and read them from the file as well. The card above reports what its
  // thumbnail decoded, which only happens if a thumbnail rendered — so a
  // source the picker couldn't preview (or a field the eye never reached)
  // left width/height claiming the size was "inferred". Astro infers nothing
  // for a local asset: it reads the real size out of the file, and so do we.
  const srcProp = props.src;
  // A bare `<img src />` has no value to size against — same as no `src` prop.
  const srcValue = srcProp && srcProp.type !== 'bare' ? srcProp.value : undefined;
  const srcKey = srcProp ? `${srcProp.type}:${srcValue}` : '';
  useLoad(async (signal) => {
    if (!srcProp || !projectPath) return;
    const fromRel = async (rel: string | null | undefined) => {
      if (!rel) return;
      const r = await assetRepo.dimensions({ projectPath, rel });
      if (!signal.aborted && r.ok && r.value?.dims) setSrcDims(r.value.dims ?? null);
    };

    if (srcProp.type === 'string') {
      const value = String(srcValue || '');
      // A remote source is the one case Astro really does infer — leave it.
      if (!value || /^(https?:)?\/\//.test(value) || value.startsWith('data:')) return;
      await fromRel(`public/${value.replace(/^\//, '')}`);
      return;
    }
    const binding = assetImportOf(srcValue, dataCtx?.imports);
    if (!binding || !filePath) return;
    const r = await ipc.src.resolvePath({ projectPath, fromFile: filePath, spec: binding.spec });
    if (!signal.aborted && r.ok && r.value?.ok) await fromRel(r.value.rel);
  }, [srcKey, projectPath, filePath]);

  // What Astro will do with whatever is in `src`, which decides whether the
  // optimisation props mean anything:
  //   'svg'    — passed through untouched, however it's asked to be encoded
  //   'public' — served as-is; Astro never reads files under public/
  //   'asset' / 'remote' — processed normally
  // The type system can't say this (the prop is valid, the value is what makes
  // it moot) and the component can only warn about it at runtime, so the panel
  // is the only place it can be said before the fact.
  const srcKind = React.useMemo(() => {
    if (!srcProp) return null;
    const isSvg = (s: string) => /\.svg(\?|#|$)/i.test(String(s || ''));
    if (srcProp.type === 'string') {
      const v = String(srcValue || '');
      if (!v) return null;
      if (isSvg(v)) return 'svg';
      return /^(https?:)?\/\//.test(v) || v.startsWith('data:') ? 'remote' : 'public';
    }
    const binding = assetImportOf(srcValue, dataCtx?.imports);
    if (!binding) return null;
    return isSvg(binding.spec) ? 'svg' : 'asset';
  }, [srcKey, dataCtx?.imports]);

  // Changing the discriminant changes which props exist. The ones that no
  // longer apply are removed, not just hidden — leaving them in the markup
  // means the file carries props the component will ignore, and they would
  // reappear the moment the discriminant went back. Same edit, so it is one
  // undo, and the value is recoverable that way.
  // Values a discriminant switch took away, per node, kept only while the
  // panel is up: flicking variant → full-width → constrained should hand
  // `sizes` back, but reopening the project shouldn't resurrect it.
  const stashRef = useRef<Record<string, Record<string, AttrValue>>>({});

  const setPropCascading = (fieldName: string, value: AttrValue | undefined, immediate?: boolean) => {
    // Setting a prop can move which branch applies, and the props the new
    // branch forbids have to go — leaving them means the file carries props
    // the component ignores, and they would reappear on switching back. Same
    // edit, so it is one undo and the values come back together.
    const next: Record<string, AttrValue | undefined> = { ...props, [fieldName]: value };
    if (value === undefined) delete next[fieldName];
    // Which props this branch rules out, and every prop the same union covers
    // — the second set bounds what a switch back is allowed to bring in, so a
    // value held for one union can't be restored by an edit to another.
    const forbidden = new Set<string>();
    const involved = new Set<string>();
    for (const union of unions) {
      if (!union.names.includes(fieldName)) continue;
      for (const name of union.names) involved.add(name);
      // How this union decides which branch applies. When the edited prop is
      // one the branches pin to a literal (variant: "constrained"), the value
      // just picked settles it on its own — the props the losing branches
      // allowed are precisely the ones to clear, so they mustn't get a vote.
      // Otherwise the branch is discriminated by presence (`href?: never`) and
      // what's set is the only evidence there is.
      const pinsField = union.branches.some((b) =>
        Object.prototype.hasOwnProperty.call(b.pins, fieldName)
      );
      const pinsMatch = (b: UnionBranch) => {
        for (const [name, want] of Object.entries(b.pins)) {
          const set = next[name];
          const have = set
            ? (set.type === 'bare' ? 'true' : String(set.value ?? ''))
            : (schema.find((x) => x.name === name)?.default ?? undefined);
          // `want` is the set of values this branch allows for that prop —
          // one for `variant: "autofit"`, several for `"autofit" | "autofill"`.
          if (have !== undefined && !want.includes(String(have))) return false;
        }
        return true;
      };
      const fits = union.branches.filter((b) => {
        if (!pinsField) for (const name of b.forbids) if (next[name] !== undefined) return false;
        return pinsMatch(b);
      });
      const live = fits.length ? fits : union.branches;
      for (const name of union.names) {
        if (name === fieldName) continue;
        if (live.every((b) => b.forbids.includes(name))) forbidden.add(name);
      }
    }

    const stash = stashRef.current[node.id] || (stashRef.current[node.id] = {});
    // Writing a prop by hand supersedes whatever was held for it.
    delete stash[fieldName];

    const patch: Record<string, AttrValue | undefined> = { [fieldName]: value };
    for (const name of forbidden) {
      const held = props[name];
      if (held === undefined) continue;
      stash[name] = held; // held, so switching back can put it back
      patch[name] = undefined;
    }
    // Switching back: anything set aside that this branch allows again, and
    // that nothing has written in the meantime, returns exactly as it was.
    for (const [name, held] of Object.entries(stash)) {
      if (!involved.has(name) || forbidden.has(name)) continue;
      if (props[name] !== undefined) continue;
      patch[name] = held;
      delete stash[name];
    }

    if (Object.keys(patch).length === 1 || !onSetProps) {
      onSetProp(fieldName, value, immediate);
      return;
    }
    onSetProps(node.id, patch);
  };

  // A union type says which props go together. The panel matches what is
  // currently set against each branch and shows only the branches that could
  // still apply — so `type` disappears once `href` is filled, and `sizes` once
  // the variant is one that forbids it.
  //
  // Discrimination is by value (`variant: "fixed"`) or by presence
  // (`href?: never`); both are the same test here. When more than one branch
  // still fits — nothing set yet — everything shows, because the type hasn't
  // ruled anything out.
  const unions = schema.find((f) => f.unions)?.unions || [];
  const effective = (name: string): string | undefined => {
    const set = props[name];
    if (set) return set.type === 'bare' ? 'true' : String(set.value ?? '');
    const f = schema.find((x) => x.name === name);
    return f?.default === undefined ? undefined : String(f.default);
  };
  // Which branches still fit what is set. One prop can be left out of the
  // test: asking what a prop may be set to cannot be answered by the branches
  // its own current value already chose — that reasoning ends with the
  // variant dropdown offering the variant it is on, and no way back.
  const branchesFitting = (ignore: string | null) =>
    unions.map((union) => {
      const fits = union.branches.filter((b) => {
        // A branch is out if something set on the node is forbidden there…
        for (const name of b.forbids) {
          if (name !== ignore && props[name] !== undefined) return false;
        }
        // …or if it fixes a prop to a value the node doesn't have.
        for (const [name, want] of Object.entries(b.pins)) {
          if (name === ignore) continue;
          const have = effective(name);
          if (have !== undefined && !want.includes(String(have))) return false;
        }
        return true;
      });
      // No branch fits (the markup is already invalid) — show everything
      // rather than hide the fields needed to fix it.
      return fits.length ? fits : union.branches;
    });

  const liveBranches = branchesFitting(null);
  // A prop whose fallback differs per branch has no single answer for the
  // field — `label` reads Play on a play control and Close on a close one —
  // but the branch in force has one, and the panel already knows which branch
  // that is. Only claimed when every branch still standing agrees: with the
  // variant unset, several fit, and the field would otherwise show whichever
  // was declared first.
  const branchDefault = (name: string): unknown => {
    let found: unknown;
    for (const [i, union] of unions.entries()) {
      if (!union.names.includes(name)) continue;
      for (const b of liveBranches[i]) {
        // A branch may answer with a rule rather than a value: "Next, or
        // Previous when direction is back" turns on a prop this panel is
        // already holding, so it can be weighed rather than only shown.
        const rule = b.rules?.[name];
        const v = rule
          ? effective(rule.prop) === rule.is
            ? rule.then
            : rule.otherwise
          : b.defaults?.[name];
        if (v === undefined) continue;
        if (found !== undefined && found !== v) return undefined;
        found = v;
      }
    }
    return found;
  };

  // A branch may allow fewer values than the prop as a whole: emphasis is
  // primary, secondary or link on the main button, and only the first two on
  // a mark, which has no line of text to draw a rule under. The union says so
  // already and the panel knows which branch is in force, so the list offered
  // is that branch's rather than the sum of all of them.
  //
  // A branch that fixes nothing allows everything, and a value already in the
  // markup stays in the list whatever the branch says — hiding it would leave
  // markup the panel disagrees with and no way to see it, let alone fix it.
  //
  // The prop that CHOOSES the branch is the exception, and it has to be: the
  // props a branch allows are its consequences, not its conditions. `pressed`
  // exists only on a play control, so a paused one has it set — and the close
  // and arrow branches forbid it, which left the variant list offering main and
  // play and no way to reach the other two. Nothing was wrong with the markup
  // and nothing said so; the switch was simply not on offer. It is a switch the
  // panel already knows how to make: setPropCascading clears what the new
  // branch forbids and hands it back on the way in.
  //
  // A prop chooses the branch when its pinned values name at most one branch
  // each — pick one and the branch is settled. `emphasis` is pinned in every
  // branch too, and its sets overlap (primary is allowed on all four variants),
  // so choosing it settles nothing and it narrows as before.
  const choosesBranch = (union: UnionSpec, name: string): boolean => {
    const seen = new Set<string>();
    let pinning = 0;
    for (const b of union.branches) {
      const pinned = b.pins?.[name];
      if (!pinned) continue;
      pinning++;
      for (const v of pinned) {
        if (seen.has(v)) return false;
        seen.add(v);
      }
    }
    return pinning > 1;
  };

  const narrowOptions = (field: SchemaField): SchemaField => {
    if (!field.options?.length) return field;
    let allowed: string[] | undefined;
    const fitting = branchesFitting(field.name);
    for (const [i, union] of unions.entries()) {
      if (!union.names.includes(field.name)) continue;
      if (choosesBranch(union, field.name)) continue;
      for (const b of fitting[i]) {
        const pinned = b.pins?.[field.name];
        if (!pinned) return field;
        allowed = allowed ? [...new Set([...allowed, ...pinned])] : [...pinned];
      }
    }
    if (!allowed) return field;
    const set = props[field.name];
    const keep = set && set.type === 'string' ? set.value : undefined;
    const options = field.options.filter(
      (o) => allowed.includes(o) || o === keep
    );
    return options.length && options.length < field.options.length
      ? { ...field, options }
      : field;
  };

  const appliesNow = (field: SchemaField): boolean => {
    for (const [i, union] of unions.entries()) {
      if (!union.names.includes(field.name)) continue;
      if (liveBranches[i].every((b) => b.forbids.includes(field.name))) return false;
    }
    return true;
  };

  // The class field, wherever it came from: the element's schema, a
  // component's declared prop, or the markup itself. Rendered on its own,
  // below the props and above Attributes. Defined here rather than up with
  // the other field lists because it asks `appliesNow` — reading a `const`
  // above its declaration is a ReferenceError, not a warning.
  // The data picker over the Content field, and the way into the editor's
  // caret once something is chosen.
  const [contentPicker, setContentPicker] = useState<{ left: number; top: number; width: number } | null>(
    null,
  );
  const contentInsertRef = useRef<{ insert: (path: string) => void } | null>(null);

  // The folded "Settings" group at the foot of the panel. Kept on the panel
  // (not per node) so opening it once keeps it open as you move around — and
  // kept at MODULE scope, because "as you move around" includes elements that
  // have no settings at all. The panel returns early for those (a condition, a
  // text node), and a render that calls no hooks throws away the hook state of
  // the ones that did: the group came back closed after every such visit.
  const [settingsOpen, setSettingsOpenState] = useState(mode === 'settings' || settingsGroupOpen);
  const setSettingsOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    settingsGroupOpen = typeof next === 'function' ? next(settingsGroupOpen) : next;
    setSettingsOpenState(settingsGroupOpen);
  };

  // Impulse to focus the class field (Settings tab always shows it; `all`
  // still needs the accordion open first).
  const [wantClassFocus, setWantClassFocus] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const settingsVisible = mode === 'settings' || settingsOpen;
  const [seenFocusClass, setSeenFocusClass] = useState<unknown>(undefined);
  if (!Object.is(seenFocusClass, focusClass)) {
    setSeenFocusClass(focusClass);
    if (focusClass) {
      if (mode !== 'settings') setSettingsOpen(true);
      setWantClassFocus(true);
    }
  }
  useExternalSync(() => {
    if (!wantClassFocus || !settingsVisible) return;
    setWantClassFocus(false);
    const input = rootRef.current?.querySelector<HTMLElement>('.class-input-field');
    if (!input) return;
    input.focus();
    input.closest('.props-field')?.scrollIntoView({ block: 'nearest' });
  }, [wantClassFocus, settingsVisible]);

  // Double-clicking text on the canvas, forwarded the same way: caret in the
  // Content field, at the end of what's already written. No group to open
  // first — Content sits at the top of the panel — but still an effect, so
  // the field belongs to the node that was double-clicked and not the one
  // that was selected a render ago.
  useExternalSync(() => {
    if (!focusContent) return;
    const field = rootRef.current?.querySelector<HTMLElement>('.rich-content');
    if (!field) return;
    field.focus();
    // Land after the last character rather than at the top: the gesture means
    // "let me write here", and a caret parked before the first word makes
    // typing insert in front of the sentence.
    const range = document.createRange();
    range.selectNodeContents(field);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    field.closest('.props-field')?.scrollIntoView({ block: 'nearest' });
  }, [focusContent]);

  const classField =
    schema.find((f) => f.name === 'class' && appliesNow(f)) ||
    (props.class !== undefined ? { name: 'class', type: 'string' } : null);

  // Inline styles, directly under the class field. Anything that renders a
  // real element has one, whatever it declares; a component only when it
  // takes the attribute (…rest) or already carries it, so the panel never
  // offers a prop the component would ignore. Always the CSS editor, even
  // when a component types it `style?: string`.
  const styleField =
    allowAttrs || props.style !== undefined
      ? { ...(schema.find((f) => f.name === 'style') || {}), name: 'style', type: 'style' }
      : null;

  // The page's wrapper switches through the same Tag field as everything else
  // — it just answers with a layout rather than a tag, so its list is the
  // project's layouts and the change goes through the import rewrite.
  const layoutTag = isLayout && !!onChangeLayout && Array.isArray(layouts) && layouts.length > 0;
  const changeToLayout = (name: string): boolean => {
    // The wrapper is an import, not markup: a name no layout file provides
    // can't be written, so the field puts the old one back.
    if (!layouts?.some((l) => l.name === name)) return false;
    onChangeLayout?.(name);
    return true;
  };

  // Anything with a real tag or component name — not a loop, a condition, a
  // comment or a slot (switching a slot away would be a one-way door).
  const showTagField =
    !isSlot &&
    (layoutTag ||
      (!!onChangeTag && !isLayout && (node.kind === 'element' || node.kind === 'component')));
  const tagChangeHandler = layoutTag ? changeToLayout : onChangeTag;

  const hasSettings =
    showTagField ||
    !!classField ||
    !!styleField ||
    allowAttrs ||
    showSlotField ||
    !!(onSetComment && (node.kind === 'element' || node.kind === 'component'));
  // How many of them actually carry something, shown on the closed header.
  const settingsCount =
    (props.class !== undefined ? 1 : 0) +
    (props.style !== undefined ? 1 : 0) +
    attrNames.length +
    (comment ? 1 : 0) +
    (props.slot !== undefined ? 1 : 0);

  const onPickDimensions = (fieldName: string, dims: { w?: number; h?: number } | undefined) => {
    if (!onSetProps || !node || !dims?.w || !dims?.h) return;
    if (!/^(src|poster)$/i.test(fieldName)) return;
    const takes = (n: string) => (schema || []).some((f) => f.name === n);
    const patch: Record<string, AttrValue> = {};
    if (takes('width')) patch.width = { type: 'expr', value: String(dims.w) };
    if (takes('height')) patch.height = { type: 'expr', value: String(dims.h) };
    if (Object.keys(patch).length) onSetProps(node.id, patch);
  };

  const layerLabelField =
    onSetComment && (node.kind === 'element' || node.kind === 'component') ? (
      <CommentField key="comment" value={comment} onCommit={onSetComment} />
    ) : null;

  return (
    // Every button in the panel taps, and every dropdown under it sounds its
    // highlight — the same two the style panel makes, wired the same way. The
    // click handler sits here rather than on each button because a popover
    // portals to <body> and React still sends its events up the tree that
    // rendered it; SoundHere is what carries the same fact to the menus, which
    // cannot be reached by a DOM ancestor at all. Silent unless the setting is
    // on.
    <SoundHere>
      <div
        className="panel__body__view"
        style={{ padding: 0 }}
        ref={rootRef}
        onClick={(event) => {
          const button = event.target instanceof Element ? event.target.closest('button') : null;
          if (button && !button.disabled) clickNote();
        }}
      >
        {/* A slot isn't a tag choice — it's where the caller's content plugs
            in. Renaming it would silently turn it into an empty element. */}

        {mode === 'settings' ? layerLabelField : null}
        {showContentField && (
          <div className="props-field" key="content">
            <label onClick={noLabelActivation}>
              <span className="prop-label">
                <VariableTextSizeIcon size={12} className="prop-label-icon" />
                {isSlot ? 'Fallback' : 'Content'}
              </span>
              {/* Text can hold data too — the same handle, the same picker,
                  dropping the same chip in at the caret. Without it, putting a
                  field into a sentence means knowing to type
                  `{post.data.title}`. */}
              <BindHandle
                active={!!contentPicker}
                onOpen={(host) => {
                  if (contentPicker) {
                    setContentPicker(null);
                    return;
                  }
                  const r = host?.getBoundingClientRect();
                  if (!r) return;
                  setContentPicker({
                    left: r.left,
                    top: Math.min(r.bottom + 4, Math.max(60, window.innerHeight - 340)),
                    width: Math.max(r.width, 240),
                  });
                }}
              />
            </label>
            <RichContent
            key={node.id}
            nodes={node.children}
            bindCtx={bindContext || loopContext}
            insertRef={contentInsertRef}
            onChange={onSetInline}
          />
            {contentPicker && (
              <FieldDataPicker
                pos={contentPicker}
                bindCtx={bindContext || loopContext}
                current={null}
                onPick={(path) => {
                  setContentPicker(null);
                  contentInsertRef.current?.insert(path);
                }}
                onClose={() => setContentPicker(null)}
              />
            )}
            {isSlot && (
              <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 6, lineHeight: 1.5 }}>
                Shown only when whatever uses this component passes nothing for
                the slot.
              </div>
            )}
          </div>
        )}
        {showLooseTextField && (
          <div className="props-field" key="loose-text">
            <label onClick={noLabelActivation}>
              <span className={`prop-label${looseText ? ' set' : ''}`}>
                <VariableTextSizeIcon size={12} className="prop-label-icon" />
                Content
              </span>
            </label>
            <AutoTextarea
              key={node.id}
              minRows={2}
              value={looseText ? looseText.value || '' : ''}
              placeholder="Text alongside the children below"
              onChange={(e) => onSetContent(e.target.value)}
            />
          </div>
        )}
        {showElementSchema && schema
          .filter(appliesNow)
          .filter((f) => f.name !== 'class' && !(styleField && f.name === 'style'))
          .map((field) => (
          <PropField
            key={field.name}
            nodeKey={node.id}
            bindCtx={bindContext || loopContext || {}}
            field={narrowOptions(field)}
            branchDefault={branchDefault(field.name)}
            value={propFieldValue(props[field.name])}
            slotOptions={slotOptions}
            projectClasses={projectClasses}
            assetCtx={{ projectPath, filePath, nodeName: node.name, onPickDimensions, srcDims, onSrcDimensions: setSrcDims, siblingProps: props, srcKind, onPickAsset: onSetAssetProp && ((f, picked) => onSetAssetProp(node.id, f, picked)) }}
            linkContext={linkContext}
            dataCtx={dataCtx}
            onChange={(v, immediate) => setPropCascading(field.name, v, immediate)}
          />
        ))}
        {!hideLooseProps && extraProps
          .filter((name) => name !== 'class' && !(styleField && name === 'style'))
          .map((name) => (
          <PropField
            key={name}
            nodeKey={node.id}
            bindCtx={bindContext || loopContext || {}}
            field={{ name, type: 'other' }}
            value={propFieldValue(props[name])}
            slotOptions={slotOptions}
            projectClasses={projectClasses}
            assetCtx={{ projectPath, filePath, nodeName: node.name, onPickDimensions, srcDims, onSrcDimensions: setSrcDims, siblingProps: props, srcKind, onPickAsset: onSetAssetProp && ((f, picked) => onSetAssetProp(node.id, f, picked)) }}
            linkContext={linkContext}
            dataCtx={dataCtx}
            onChange={(v, immediate) => onSetProp(name, v, immediate)}
          />
        ))}
        {/* Class, attributes, comment, slot — folded under "Settings" when this
            panel also shows schema props (`mode="all"`). On the Settings tab
            (`mode="settings"`) the fold is skipped: you're already there. */}
        {hasSettings && !hideSettings && mode !== 'settings' && (
          <div className={`props-group ${settingsOpen ? 'open' : ''}`}>
            <button
              type="button"
              className="props-group-head"
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen((v) => !v)}
            >
              <span className="props-group-name">Settings</span>
              {/* Something set in there is worth knowing about without opening
                  it — otherwise a class you gave the element looks lost. */}
              {!settingsOpen && settingsCount > 0 && (
                <span className="props-group-count">{settingsCount}</span>
              )}
              <ChevronRightIcon size={11} className="props-group-chevron" />
            </button>
          </div>
        )}
        {hasSettings && !hideSettings && (mode === 'settings' || settingsOpen) && (
        <>
        {mode !== 'settings' ? layerLabelField : null}
        {/* First in Settings, and on every node: the tag is what the node IS,
            and it's how a <div> becomes a component (or a component becomes a
            <div>) without going to the code. */}
        {showTagField && tagChangeHandler && (
          <TagField
            key="tag"
            // A layout shows (and offers) the layout it resolves to, not the
            // local name the page imported it under — that name is a detail of
            // this page, while the file is what you're choosing between.
            tag={(layoutTag ? currentLayoutName || node.name : node.name) || ''}
            options={
              layoutTag && layouts
                ? layouts.map((l): TagOption => ({ name: l.name, kind: 'layout' }))
                : tagOptions
            }
            onChangeTag={tagChangeHandler}
          />
        )}
        {classField && (
          <PropField
            key="class"
            nodeKey={node.id}
            bindCtx={bindContext || loopContext || {}}
            field={classField}
            value={propFieldValue(props.class)}
            slotOptions={slotOptions}
            projectClasses={projectClasses}
            assetCtx={{ projectPath, filePath, nodeName: node.name, onPickDimensions, srcDims, onSrcDimensions: setSrcDims, siblingProps: props, srcKind, onPickAsset: onSetAssetProp && ((f, picked) => onSetAssetProp(node.id, f, picked)) }}
            linkContext={linkContext}
            dataCtx={dataCtx}
            onChange={(v, immediate) => setPropCascading('class', v, immediate)}
          />
        )}
        {styleField && (
          <PropField
            // The editor is mounted with its text and doesn't re-sync, so it
            // has to be a new one per node — otherwise selecting a sibling
            // would leave the previous element's CSS sitting in the field.
            key={`style:${node.id}`}
            nodeKey={node.id}
            bindCtx={bindContext || loopContext || {}}
            field={styleField}
            value={propFieldValue(props.style)}
            slotOptions={slotOptions}
            projectClasses={projectClasses}
            linkContext={linkContext}
            dataCtx={dataCtx}
            onChange={(v, immediate) => setPropCascading('style', v, immediate)}
          />
        )}
        {allowAttrs && (
          <AttributesSection
            key="attrs"
            node={{ id: node.id, props }}
            names={attrNames}
            projectPath={projectPath}
            bindCtx={bindContext || loopContext || {}}
            onSetProp={onSetProp}
            onSetProps={onSetProps}
            onRenameProp={onRenameProp}
          />
        )}
        {/* `slot` is not a prop of this component — it tells the PARENT where to
            put it — so it sits apart from the component's own props, last of
            all, below even the comment. */}
        {showSlotField && (
          <PropField
            key="slot"
            bindCtx={bindContext || loopContext || {}}
            dataCtx={dataCtx}
            field={{ name: 'slot', type: 'slot' }}
            value={propFieldValue(props.slot)}
            slotOptions={slotOptions}
            onChange={(v, immediate) => onSetProp('slot', v, immediate)}
          />
        )}
        </>
        )}
        {!isLayout &&
          !allowAttrs &&
          schema.length === 0 &&
          extraProps.length === 0 &&
          !showContentField && (
            <div className="props-empty">
              {node.kind === 'element'
                ? 'This HTML element has no attributes set.'
                : 'This component declares no props (add an interface Props or an Astro.props destructure to expose some).'}
            </div>
          )}
      </div>
    </SoundHere>
  );
}


// The HTML comment directly above this node — the note the structure shows
// beside its name. Written as you type, so that label keeps up with the field:
// the write is coalesced and the save debounced (see setComment), so a burst of
// typing is still one save and one undo step. Clearing the field removes the
// comment node.
function CommentField({
  value,
  onCommit,
}: {
  value?: string;
  onCommit: (text: string) => void;
}) {
  const [draft, setDraft] = useState(value ?? '');
  // Re-sync when the model changes underneath (undo, external edit) — but not
  // while typing, or the caret would jump.
  const focused = useRef(false);
  const [seenValue, setSeenValue] = useState(value);
  if (seenValue !== value) {
    setSeenValue(value);
    if (!focused.current) setDraft(value ?? '');
  }
  const commit = (text = draft) => {
    const next = text.trim();
    if (next !== (value ?? '').trim()) onCommit(next);
  };
  return (
    <div className="props-field props-comment">
      <label onClick={noLabelActivation}>
        <span className="prop-label">
          <CommentIcon size={12} className="prop-label-icon" />
          Layer label
        </span>
      </label>
      <AutoTextarea
        minRows={1}
        aria-label="Layer label"
        placeholder="Name this layer in Structure"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          commit(e.target.value);
        }}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; commit(); }}
      />
    </div>
  );
}

