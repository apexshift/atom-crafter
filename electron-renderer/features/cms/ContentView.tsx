import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ipc } from '../../platform/ipc';
import { assetRepo } from '../../platform/assetRepo';
import { confirmDialog } from '../../primitives/ui/ConfirmDialog.jsx';
import {
  PlusIcon,
  CloseIcon,
  ChevronRightIcon,
  TrashIcon,
  DragIcon,
  CheckIcon,
  HideIcon,
  HelpCircleIcon,
} from '../../primitives/icons/index.ts';
import AutoTextarea from '../../primitives/ui/AutoTextarea.jsx';
import CodeEditor from '../../primitives/ui/CodeEditor.jsx';
import AssetField from '../../primitives/ui/AssetField.jsx';
import ExprInput from '../../primitives/ui/ExprInput.jsx';
import useListReorder from '../../primitives/ui/useListReorder.js';
import {
  collectionFields,
  describeField,
  editsBetween,
  fieldIssue,
  hintFor,
  labelize,
  memberFor,
  type ContentField,
  type JsonSchemaNode,
} from './contentSchema.js';
import type { ContentRenamePlanResult } from '../../../shared/ipcContracts.js';
import type { UndoCommand } from '../../../engine/page/history.ts';

// The editor for an Astro content collection.
//
// Everything it draws comes from the project's own content config: which
// collections exist, what each entry may hold, and which of them can be written
// at all (see electron/content/contentConfig.js). That is the difference between this
// and the JSON editor next door — there, the shape is guessed from the data,
// and a field is whatever the values look like. Here the schema is the truth,
// so a field can be required, bounded, referenced, one of twelve kinds of
// block, or not editable at all, and the form says so before the build does.
//
// A save writes the fields that changed and nothing else. That rule is worth
// stating plainly because breaking it is invisible: a form that hands back its
// whole state writes every default into every file it touches, and turns a
// one-word edit into a diff nobody can review.

const SAVE_DELAY = 400;
const CHECK_DELAY = 250;

type JsonObject = Record<string, unknown>;
type FieldPath = Array<string | number>;
type ContentTarget = { id: string; title: string };

type FieldCtx = {
  projectPath: string;
  baseDir: string;
  parsed: boolean;
  parserNote?: string;
  expanded: Set<string>;
  expand: (key: string) => void;
  inFile: (path: FieldPath) => boolean;
  issueAt: (path: FieldPath) => string | null;
};

type ContentEntry = {
  id: string;
  title?: string;
  file: string;
  rel?: string;
  locator?: unknown;
  data: unknown;
  body?: unknown;
  hasBody?: boolean;
  [key: string]: unknown;
};

type ContentCollectionInfo = {
  schema?: unknown;
  editable?: boolean;
  error?: string | null;
  loader?: { file?: string; [key: string]: unknown };
  [key: string]: unknown;
};

type ContentViewState = {
  collection?: ContentCollectionInfo;
  entries?: ContentEntry[];
  parsed?: boolean;
  parserNote?: string;
  idNote?: string;
  readOnly?: boolean;
  reason?: string;
  [key: string]: unknown;
};

type DraftState = { data: unknown; body?: unknown };

type ValidateIssue = { path: FieldPath; message: string };

/** Rename-plan shape the UI reads; wire result is narrowed at the boundary. */
type RenamePlanView = {
  move: { kind?: string; to?: string; note?: string; [key: string]: unknown };
  pointers: Array<{
    collection?: string;
    entryTitle?: string;
    path: Array<string | number>;
    [key: string]: unknown;
  }>;
  imageEdits?: unknown[];
  [key: string]: unknown;
};

type RenameState = {
  to: string;
  plan: RenamePlanView | null;
  error: string | null;
};

function asRenamePlan(value: ContentRenamePlanResult | null | undefined): RenamePlanView | null {
  if (!value || typeof value !== 'object') return null;
  const move = value.move && typeof value.move === 'object' ? value.move : {};
  const pointers: RenamePlanView['pointers'] = [];
  if (Array.isArray(value.pointers)) {
    for (const p of value.pointers) {
      if (!p || typeof p !== 'object') {
        pointers.push({ path: [] });
        continue;
      }
      const pathRaw = 'path' in p && Array.isArray(p.path) ? p.path : [];
      const path: Array<string | number> = [];
      for (const part of pathRaw) {
        if (typeof part === 'string' || typeof part === 'number') path.push(part);
        else path.push(String(part));
      }
      pointers.push({
        collection: 'collection' in p && p.collection != null ? String(p.collection) : undefined,
        entryTitle: 'entryTitle' in p && p.entryTitle != null ? String(p.entryTitle) : undefined,
        path,
      });
    }
  }
  return {
    ...value,
    move,
    pointers,
    imageEdits: Array.isArray(value.imageEdits) ? value.imageEdits : [],
  };
}

interface ContentViewProps {
  project: { path: string; [key: string]: unknown };
  name: string;
  hidden?: boolean;
  showToast?: (msg: string, kind?: string) => void;
  onClose: () => void;
  onSaved?: () => void;
  onRecordUndo?: (cmd: UndoCommand) => void;
}

type OnFieldChange = (value: unknown) => void;

function fieldKey(field: ContentField): string {
  return field.key ?? '';
}

function isPlainObject(v: unknown): v is JsonObject {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function cleanMessage(err: unknown): string {
  let message: string;
  if (err instanceof Error) message = err.message;
  else if (err && typeof err === 'object' && 'message' in err) message = String(err.message);
  else message = String(err);
  return message.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');
}

function dirOf(file: string): string {
  return file.split('/').slice(0, -1).join('/');
}

function asDisplayString(value: unknown): string {
  return value == null ? '' : String(value);
}

function asInputValue(value: unknown): string | number {
  if (value == null) return '';
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return String(value);
}

function asJsonSchema(value: unknown): JsonSchemaNode | null {
  if (value == null) return null;
  if (typeof value !== 'object') return null;
  if (Array.isArray(value)) return null;
  return value as JsonSchemaNode;
}

// The value a new field starts at, taken from the schema so a required field
// starts valid where it can.
function blankFor(field: ContentField | null | undefined): unknown {
  if (!field) return '';
  if ('default' in field) return field.default;
  switch (field.control) {
    case 'boolean':
      return false;
    case 'number':
      return field.constraints?.min ?? 0;
    case 'enum':
      return field.options?.[0] ?? '';
    case 'tags':
    case 'references':
    case 'list':
      return [];
    case 'record':
      return {};
    case 'object':
      return Object.fromEntries(
        (field.fields || []).filter((f) => f.required).map((f) => [fieldKey(f), blankFor(f)])
      );
    case 'union': {
      const member = field.members?.[0];
      if (!member) return {};
      return {
        ...(field.discriminator ? { [field.discriminator]: member.value } : {}),
        ...Object.fromEntries(member.fields.filter((f) => f.required).map((f) => [fieldKey(f), blankFor(f)])),
      };
    }
    default:
      return '';
  }
}

// Entries of another collection, for a reference field. Fetched once per
// collection and shared by every picker pointing at it.
const targetCache = new Map<string, ContentTarget[]>();
function useTargets(projectPath: string, name: string | undefined): ContentTarget[] | null {
  const [targets, setTargets] = useState<ContentTarget[] | null>(
    () => (name ? targetCache.get(`${projectPath}:${name}`) || null : null)
  );
  useEffect(() => {
    if (!name) return undefined;
    const key = `${projectPath}:${name}`;
    if (targetCache.has(key)) {
      setTargets(targetCache.get(key) ?? null);
      return undefined;
    }
    let alive = true;
    ipc.content
      .targets({ projectPath, name })
      .then((r) => {
        if (!r.ok) {
          if (alive) setTargets([]);
          return;
        }
        const list: ContentTarget[] = (r.value.targets || []).map((t) => ({
          id: t.id,
          title: t.title ?? t.id,
        }));
        targetCache.set(key, list);
        if (alive) setTargets(list);
      });
    return () => {
      alive = false;
    };
  }, [projectPath, name]);
  return targets;
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

function ReferenceField({
  value,
  field,
  projectPath,
  onChange,
  id,
}: {
  value: unknown;
  field: ContentField;
  projectPath: string;
  onChange: OnFieldChange;
  id?: string;
}) {
  const targets = useTargets(projectPath, field.target);
  const known = targets?.some((t) => t.id === value);
  return (
    <div className="content-ref">
      <select
        id={id}
        value={value == null ? '' : String(value)}
        onChange={(e) => onChange(e.target.value === '' ? (field.nullable ? null : undefined) : e.target.value)}
      >
        <option value="">{field.nullable ? 'None' : 'Choose an entry…'}</option>
        {(targets || []).map((t) => (
          <option key={t.id} value={t.id}>
            {t.title === t.id ? t.id : `${t.title} — ${t.id}`}
          </option>
        ))}
        {/* An entry that has been deleted or renamed is still what the file
            says, and hiding it would quietly rewrite the value on next save. */}
        {value != null && value !== '' && targets && !known ? (
          <option value={asDisplayString(value)}>{asDisplayString(value)} (missing)</option>
        ) : null}
      </select>
      {value != null && value !== '' && targets && !known ? (
        <div className="content-warn">
          Nothing in {field.target} has the id “{asDisplayString(value)}”.
        </div>
      ) : null}
    </div>
  );
}

function ReferenceList({
  value,
  field,
  projectPath,
  onChange,
}: {
  value: unknown;
  field: ContentField;
  projectPath: string;
  onChange: OnFieldChange;
}) {
  const targets = useTargets(projectPath, field.target);
  const list: string[] = Array.isArray(value) ? value.map(String) : [];
  const remaining = (targets || []).filter((t) => !list.includes(t.id));
  return (
    <div className="content-reflist">
      {list.map((id, index) => {
        const target = (targets || []).find((t) => t.id === id);
        return (
          <div key={`${id}-${index}`} className="content-chip">
            <span className={target ? '' : 'missing'}>{target ? target.title : `${id} (missing)`}</span>
            <button className="ghost" title="Remove" aria-label={`Remove ${target ? target.title : id}`} onClick={() => onChange(list.filter((_, i) => i !== index))}>
              <CloseIcon size={9} />
            </button>
          </div>
        );
      })}
      <select
        value=""
        onChange={(e) => e.target.value && onChange([...list, e.target.value])}
        disabled={!remaining.length}
      >
        <option value="">{remaining.length ? 'Add…' : 'Nothing left to add'}</option>
        {remaining.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title === t.id ? t.id : `${t.title} — ${t.id}`}
          </option>
        ))}
      </select>
    </div>
  );
}

function TagsField({ value, onChange, id }: { value: unknown; onChange: OnFieldChange; id?: string }) {
  const list: string[] = Array.isArray(value) ? value.map(String) : [];
  const [draft, setDraft] = useState('');
  const add = () => {
    const next = draft.trim();
    if (!next) return;
    onChange([...list, next]);
    setDraft('');
  };
  return (
    <div className="content-tags">
      {list.map((tag, index) => (
        <span key={`${tag}-${index}`} className="content-chip">
          {tag}
          <button className="ghost" title="Remove" aria-label={`Remove ${tag}`} onClick={() => onChange(list.filter((_, i) => i !== index))}>
            <CloseIcon size={9} />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        placeholder="Add…"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          }
          if (e.key === 'Backspace' && !draft && list.length) onChange(list.slice(0, -1));
        }}
      />
    </div>
  );
}

type FieldWidgetProps = {
  field: ContentField;
  value: unknown;
  ctx: FieldCtx;
  path: FieldPath;
  onChange: OnFieldChange;
  id?: string;
};

// An object whose keys the user names: feature flags, add-ons.
function RecordField({ value, field, ctx, path, onChange }: FieldWidgetProps) {
  const record = isPlainObject(value) ? value : {};
  const [adding, setAdding] = useState('');
  const valueField = field.value;
  return (
    <div className="cms-group-box">
      {Object.entries(record).map(([key, entry]) => (
        <div key={key} className="content-record-row">
          <div className="content-record-head">
            <input
              className="content-key"
              value={key}
              onChange={(e) => {
                const next: JsonObject = {};
                for (const [k, v] of Object.entries(record)) next[k === key ? e.target.value : k] = v;
                onChange(next);
              }}
            />
            <button className="ghost danger" title="Remove" aria-label={`Remove ${key}`} onClick={() => {
              const next = { ...record };
              delete next[key];
              onChange(next);
            }}>
              <TrashIcon size={11} />
            </button>
          </div>
          {valueField && (
            <FieldControl
              field={{ ...valueField, key }}
              value={entry}
              ctx={ctx}
              path={[...path, key]}
              onChange={(v) => onChange({ ...record, [key]: v })}
            />
          )}
        </div>
      ))}
      <div className="content-record-add">
        <input
          value={adding}
          placeholder="New key…"
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !adding.trim()) return;
            onChange({ ...record, [adding.trim()]: blankFor(valueField) });
            setAdding('');
          }}
        />
        <button
          className="cms-add"
          disabled={!adding.trim()}
          onClick={() => {
            onChange({ ...record, [adding.trim()]: blankFor(valueField) });
            setAdding('');
          }}
        >
          <PlusIcon size={11} /> Add
        </button>
      </div>
    </div>
  );
}

// A value that can be one of several shapes. Switching kind keeps whatever the
// new shape also has, and remembers the rest: picking the wrong kind by
// accident should not be how an entry loses its content.
function UnionField({ field, value, ctx, path, onChange }: FieldWidgetProps) {
  const member = memberFor(field, value);
  const stash = useRef(new Map<string, JsonObject>());
  const key = field.discriminator;
  const current = isPlainObject(value) ? value : {};

  const switchTo = (next: string) => {
    const target = (field.members || []).find((m) => String(m.value) === String(next));
    if (!target) return;
    stash.current.set(String(key ? current[key] : ''), current);
    const rememberedRaw = stash.current.get(String(target.value)) || {};
    const keep: JsonObject = {};
    for (const f of target.fields) {
      const fk = fieldKey(f);
      if (!fk) continue;
      if (fk in rememberedRaw) keep[fk] = rememberedRaw[fk];
      else if (fk in current) keep[fk] = current[fk];
      else if (f.required) keep[fk] = blankFor(f);
    }
    onChange({ ...(key ? { [key]: target.value } : {}), ...keep });
  };

  return (
    <div className="content-union">
      {key && (
        <div className="content-union-head">
          <label>{labelize(key)}</label>
          <select value={String(current[key] ?? '')} onChange={(e) => switchTo(e.target.value)}>
            {(field.members || []).map((m) => (
              <option key={String(m.value)} value={String(m.value)}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="cms-group-box">
        {(member?.fields || []).map((f) => {
          const fk = fieldKey(f);
          return (
            <FieldRow
              key={fk}
              field={f}
              value={current[fk]}
              ctx={ctx}
              path={[...path, fk]}
              onChange={(v) =>
                onChange(v === undefined ? omit(current, fk) : { ...current, [fk]: v })
              }
            />
          );
        })}
      </div>
    </div>
  );
}

const omit = (object: JsonObject, key: string): JsonObject => {
  const next = { ...object };
  delete next[key];
  return next;
};

// A repeatable list: blocks on a landing page, steps in a recipe, responses on
// an endpoint. Item bounds come from the schema, so "add" stops at the maximum
// and the last item cannot be removed below the minimum.
function ListField({ field, value, ctx, path, onChange }: FieldWidgetProps) {
  const list: unknown[] = Array.isArray(value) ? value : [];
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const item: ContentField = field.item || {
    key: null,
    label: null,
    control: 'text',
    required: false,
    nullable: false,
    description: null,
    constraints: {},
    transform: false,
    coerced: false,
  };
  const min = field.constraints?.minItems ?? 0;
  const max = field.constraints?.maxItems ?? Infinity;
  const complex = ['object', 'union'].includes(item.control);

  const move = (from: number, to: number) => {
    if (from == null || to == null || from === to) return;
    const next = [...list];
    const [moved] = next.splice(from, 1);
    next.splice(to > from ? to - 1 : to, 0, moved);
    onChange(next);
  };
  const reorder = useListReorder({ count: list.length, onMove: move });

  const titleOf = (entry: unknown, index: number): string => {
    if (!isPlainObject(entry)) return String(entry ?? `Item ${index + 1}`);
    if (item.control === 'union' && item.discriminator) {
      const disc = item.discriminator;
      const member = (item.members || []).find((m) => m.value === entry[disc]);
      const label = member?.label || entry[disc];
      const name = entry.heading || entry.title || entry.label || entry.id;
      return name ? `${label} — ${name}` : String(label ?? '');
    }
    for (const key of ['title', 'name', 'label', 'heading', 'question', 'status']) {
      if (entry[key]) return String(entry[key]);
    }
    return `Item ${index + 1}`;
  };

  if (!complex) {
    return (
      <div className="content-simple-list">
        {list.map((entry, index) => (
          <div key={index} className="content-simple-row">
            <FieldControl
              field={item}
              value={entry}
              ctx={ctx}
              path={[...path, index]}
              onChange={(v) => onChange(list.map((old, i) => (i === index ? v : old)))}
            />
            <button
              className="ghost danger"
              title="Remove item"
              aria-label="Remove item"
              disabled={list.length <= min}
              onClick={() => onChange(list.filter((_, i) => i !== index))}
            >
              <TrashIcon size={11} />
            </button>
          </div>
        ))}
        <button className="cms-add" disabled={list.length >= max} onClick={() => onChange([...list, blankFor(item)])}>
          <PlusIcon size={11} /> Add
        </button>
      </div>
    );
  }

  return (
    <div className="cms-repeater">
      {list.map((entry, index) => (
        <div
          key={index}
          className={`cms-repeat-row ${reorder.rowClass(index)}`}
          {...reorder.rowProps(index)}
          onClick={() => setOpenIndex(index === openIndex ? null : index)}
        >
          <span className="cms-repeat-grip">
            <DragIcon size={11} />
          </span>
          <span className="cms-repeat-title">{titleOf(entry, index)}</span>
          <button
            className="ghost"
            title="Remove item"
            aria-label="Remove item"
            disabled={list.length <= min}
            onClick={(e) => {
              e.stopPropagation();
              onChange(list.filter((_, i) => i !== index));
              setOpenIndex(null);
            }}
          >
            <CloseIcon size={10} />
          </button>
          <ChevronRightIcon size={10} />
        </div>
      ))}
      {openIndex != null && list[openIndex] !== undefined && (
        <div className="content-open-item">
          <FieldControl
            field={item}
            value={list[openIndex]}
            ctx={ctx}
            path={[...path, openIndex]}
            onChange={(v) => onChange(list.map((old, i) => (i === openIndex ? v : old)))}
          />
        </div>
      )}
      <button
        className="cms-add"
        disabled={list.length >= max}
        onClick={() => {
          onChange([...list, blankFor(item)]);
          setOpenIndex(list.length);
        }}
      >
        <PlusIcon size={11} /> Add {field.label ? field.label.replace(/s$/, '').toLowerCase() : 'item'}
      </button>
    </div>
  );
}

function FieldControl({ field, value, ctx, path, onChange, id }: FieldWidgetProps) {
  const set: OnFieldChange = (v) => onChange(v);

  switch (field.control) {
    case 'boolean':
      return (
        <button id={id} type="button" className={`cms-toggle ${value ? 'on' : ''}`} onClick={() => set(!value)}>
          <span className="cms-toggle-knob" />
          <span className="cms-toggle-label">{value ? 'On' : 'Off'}</span>
        </button>
      );
    case 'number':
      return (
        <input
          id={id}
          type="number"
          step={field.constraints?.integer ? 1 : 'any'}
          min={field.constraints?.min}
          max={field.constraints?.max}
          value={asInputValue(value)}
          placeholder={'default' in field ? String(field.default) : ''}
          onChange={(e) => set(e.target.value === '' ? undefined : Number(e.target.value))}
        />
      );
    case 'enum':
      return (
        <select id={id} value={asDisplayString(value)} onChange={(e) => set(e.target.value || undefined)}>
          {!field.required && <option value="">Not set</option>}
          {(field.options || []).map((option) => (
            <option key={String(option)} value={String(option)}>
              {labelize(String(option))}
            </option>
          ))}
        </select>
      );
    case 'date':
      return (
        <input
          id={id}
          type={String(value || '').includes('T') ? 'text' : 'date'}
          value={asDisplayString(value)}
          onChange={(e) => set(e.target.value || undefined)}
        />
      );
    case 'image':
      return (
        <AssetField
          value={asDisplayString(value)}
          assets={assetRepo}
          mediaKind="image"
          projectPath={ctx.projectPath}
          // The path is written relative to the entry's own file, which is how
          // Astro follows it back into src/ — and why the same image is spelled
          // differently in two entries at different depths.
          baseDir={ctx.baseDir}
          onChange={(v: string) => set(v || undefined)}
        />
      );
    case 'reference':
      return <ReferenceField {...(id !== undefined ? { id } : {})} field={field} value={value} projectPath={ctx.projectPath} onChange={set} />;
    case 'references':
      return <ReferenceList field={field} value={value} projectPath={ctx.projectPath} onChange={set} />;
    case 'tags':
      return <TagsField {...(id !== undefined ? { id } : {})} value={value} onChange={set} />;
    case 'markdown':
      return (
        <AutoTextarea
          id={id}
          value={asDisplayString(value)}
          minRows={3}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set(e.target.value)}
        />
      );
    case 'longtext':
      return (
        <AutoTextarea
          id={id}
          value={asDisplayString(value)}
          minRows={2}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set(e.target.value)}
        />
      );
    case 'code':
      return (
        <ExprInput
          value={asDisplayString(value)}
          syncValue={asDisplayString(value)}
          onChange={set}
          onCommit={(v: string) => v !== value && set(v)}
        />
      );
    case 'object':
      return (
        <div className="cms-group-box">
          {(field.fields || []).map((f) => {
            const fk = fieldKey(f);
            return (
              <FieldRow
                key={fk}
                field={f}
                value={isPlainObject(value) ? value[fk] : undefined}
                ctx={ctx}
                path={[...path, fk]}
                onChange={(v) => {
                  const base = isPlainObject(value) ? value : {};
                  set(v === undefined ? omit(base, fk) : { ...base, [fk]: v });
                }}
              />
            );
          })}
        </div>
      );
    case 'record':
      return <RecordField field={field} value={value} ctx={ctx} path={path} onChange={set} />;
    case 'union':
      return <UnionField field={field} value={value} ctx={ctx} path={path} onChange={set} />;
    case 'list':
      return <ListField field={field} value={value} ctx={ctx} path={path} onChange={set} />;
    case 'const':
      return <input id={id} value={String(field.const)} readOnly />;
    case 'url':
    case 'email':
    case 'text':
    default:
      return (
        <input
          id={id}
          value={asDisplayString(value)}
          placeholder={'default' in field ? String(field.default) : ''}
          spellCheck={field.control !== 'text'}
          onChange={(e) => set(e.target.value === '' ? undefined : e.target.value)}
        />
      );
  }
}

function FieldRow({ field, value, ctx, path, onChange }: FieldWidgetProps) {
  const present = value !== undefined;
  const issue = ctx.issueAt(path) || (present ? fieldIssue(field, value) : field.required ? 'Required' : null);
  const hint = hintFor(field);
  // A field the file's own parser invented — it is in the entry but not in the
  // file, so there is nowhere to write it back to.
  const synthesized = ctx.parsed && !ctx.inFile(path);
  const inputId = useId();
  // Complex controls render groups of inputs, not one labelled element.
  const isGroupControl = ['object', 'record', 'union', 'list', 'references', 'image'].includes(field.control);

  // An optional field that is not in the file is offered rather than shown: an
  // empty box would be written as an empty value, and absence is a different
  // thing from empty.
  if (!present && !field.required && !ctx.expanded.has(path.join('.'))) {
    return (
      <div className="content-add-field">
        <button className="ghost" onClick={() => ctx.expand(path.join('.'))}>
          <PlusIcon size={10} /> {field.label}
        </button>
        {'default' in field && <span className="content-default">defaults to {JSON.stringify(field.default)}</span>}
      </div>
    );
  }

  return (
    <div className={`cms-field ${field.control} ${issue ? 'has-issue' : ''}`}>
      <div className="cms-field-head">
        <label htmlFor={isGroupControl ? undefined : inputId}>
          {field.label}
          {field.required && <span className="content-required" title="Required"> *</span>}
        </label>
        {field.nullable && (
          <button
            className={`content-none ${value === null ? 'on' : ''}`}
            title="Write null — the key stays, with no value"
            onClick={() => onChange(value === null ? blankFor(field) : null)}
          >
            None
          </button>
        )}
        {!field.required && present && (
          <button className="ghost content-clear" title={`Remove ${field.label}`} aria-label={`Remove ${field.label}`} onClick={() => onChange(undefined)}>
            <CloseIcon size={9} />
          </button>
        )}
        {synthesized && (
          <span className="content-note" title={ctx.parserNote}>
            <HideIcon size={10} /> from the parser
          </span>
        )}
      </div>
      {value === null ? (
        <div className="content-null">None</div>
      ) : (
        <FieldControl field={field} value={value} ctx={ctx} path={path} onChange={onChange} {...(isGroupControl ? {} : { id: inputId })} />
      )}
      {issue ? <div className="content-issue" role="alert">{issue}</div> : hint ? <div className="content-hint">{hint}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The view
// ---------------------------------------------------------------------------

function asContentEntries(value: unknown): ContentEntry[] {
  if (!Array.isArray(value)) return [];
  const out: ContentEntry[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    if (!('id' in row) || !('file' in row)) continue;
    const id = String(row.id);
    const file = String(row.file);
    const entry: ContentEntry = {
      id,
      file,
      data: 'data' in row ? row.data : {},
    };
    if ('title' in row && row.title != null) entry.title = String(row.title);
    if ('rel' in row && row.rel != null) entry.rel = String(row.rel);
    if ('locator' in row) entry.locator = row.locator;
    if ('body' in row) entry.body = row.body;
    if ('hasBody' in row) entry.hasBody = Boolean(row.hasBody);
    out.push(entry);
  }
  return out;
}

function asValidateIssues(value: unknown): ValidateIssue[] {
  if (!Array.isArray(value)) return [];
  const out: ValidateIssue[] = [];
  for (const row of value) {
    if (!row || typeof row !== 'object') continue;
    const pathRaw = 'path' in row && Array.isArray(row.path) ? row.path : [];
    const path: FieldPath = [];
    for (const part of pathRaw) {
      if (typeof part === 'string' || typeof part === 'number') path.push(part);
      else path.push(String(part));
    }
    const message = 'message' in row ? String(row.message ?? '') : '';
    out.push({ path, message });
  }
  return out;
}

export default function ContentView({ project, name, hidden, showToast, onClose, onSaved, onRecordUndo }: ContentViewProps) {
  const [state, setState] = useState<ContentViewState | null>(null); // { collection, entries, ... }
  const [sel, setSel] = useState(0);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<DraftState | null>(null); // { data, body } being edited
  const [issues, setIssues] = useState<ValidateIssue[]>([]);
  const [saved, setSaved] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set<string>());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A rename is shown before it is done: the id is what other entries point at,
  // so the plan says how many of them this touches (see electron/content/contentRefs.js).
  const [rename, setRename] = useState<RenameState | null>(null); // { to } while typing, then { plan }
  const pendingCreateId = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const result = await ipc.content.entries({ projectPath: project.path, name });
    if (!result.ok) {
      setState(null);
      showToast?.(result.error.message, 'error');
      return;
    }
    const next: ContentViewState = {
      ...result.value,
      entries: asContentEntries(result.value.entries),
      collection:
        result.value.collection && typeof result.value.collection === 'object'
          ? result.value.collection
          : undefined,
    };
    setState(next);
    setSel((s) => Math.min(s, Math.max(0, (next.entries?.length || 1) - 1)));
  }, [project.path, name, showToast]);

  useEffect(() => {
    load();
    return ipc.cms.onChanged(load);
  }, [load]);

  useEffect(() => {
    setDraft(null);
    setIssues([]);
    setExpanded(new Set());
  }, [name, sel]);

  const entries = state?.entries || [];

  useEffect(() => {
    if (!pendingCreateId.current) return;
    const id = pendingCreateId.current;
    const idx = entries.findIndex((e) => e.id === id);
    if (idx < 0) return;
    pendingCreateId.current = null;
    setSel(idx);
    setRename({ to: id, plan: null, error: null });
    // autoFocus only fires on the initial mount of the rename input, so if the
    // rename section was already open from a previous flow, focus is moved
    // imperatively after the next render instead.
    requestAnimationFrame(() => renameInputRef.current?.focus());
  }, [entries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries.map((entry, index) => ({ entry, index }));
    return entries
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => `${entry.title ?? ''} ${entry.id}`.toLowerCase().includes(q));
  }, [entries, query]);

  const entry = entries[sel];
  const data = draft ? draft.data : entry?.data;
  const body = draft && draft.body !== undefined ? draft.body : entry?.body;

  const schema = state?.collection?.schema || null;
  const shape = useMemo(() => collectionFields(asJsonSchema(schema)), [schema]);

  // Fields for an entry that has no schema at all: whatever the file holds.
  const freeformFields = useMemo(() => {
    if (!shape.freeform || !isPlainObject(data)) return [];
    return Object.keys(data).map((key) =>
      describeField(typeof data[key] === 'number' ? { type: 'number' } : { type: 'string' }, key, {})
    );
  }, [shape.freeform, data]);

  const save = useCallback(
    async (next: DraftState) => {
      if (!entry) return;
      const beforeData = entry.data;
      const beforeBody = entry.body;
      const edits = editsBetween(beforeData, next.data);
      const bodyChanged = next.body !== undefined && next.body !== entry.body;
      if (!edits.length && !bodyChanged) return;
      const entryFile = entry.file;
      const entryLocator = entry.locator;
      const entryId = entry.id;
      try {
        {
          const writeResult = await ipc.content.writeEntry({
            projectPath: project.path,
            entry: { file: entryFile, locator: entryLocator },
            edits,
            body: bodyChanged ? next.body : undefined,
          });
          if (!writeResult.ok) throw new Error(writeResult.error.message);
        }
        setSaved(true);
        setTimeout(() => setSaved(false), 1200);
        onSaved?.();
        // What is on disk is now what is on screen, so the next save compares
        // against it rather than against the file as it was opened.
        setState((s) =>
          s
            ? {
                ...s,
                entries: (s.entries || []).map((e, i) =>
                  i === sel ? { ...e, data: next.data, body: next.body ?? e.body } : e
                ),
              }
            : s
        );
        if (onRecordUndo) {
          const afterData = next.data;
          const afterBody = next.body;
          const write = async (fromData: unknown, toData: unknown, toBody: unknown) => {
            const writeEdits = editsBetween(fromData, toData);
            const applyResult = await ipc.content.writeEntry({
              projectPath: project.path,
              entry: { file: entryFile, locator: entryLocator },
              edits: writeEdits,
              body: bodyChanged ? toBody : undefined,
            });
            if (!applyResult.ok) throw new Error(applyResult.error.message);
            await load();
            onSaved?.();
          };
          onRecordUndo({
            label: `Edit entry ${entryId}`,
            coalesceKey: `content:${name}:${entryId}`,
            undo: () => write(afterData, beforeData, beforeBody),
            redo: () => write(beforeData, afterData, afterBody),
          });
        }
      } catch (err) {
        showToast?.(cleanMessage(err), 'error');
      }
    },
    [entry, project.path, sel, onSaved, showToast, onRecordUndo, load, name]
  );

  const change = useCallback(
    (next: DraftState) => {
      setDraft(next);
      if (saveTimer.current != null) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => save(next), SAVE_DELAY);
      if (checkTimer.current != null) clearTimeout(checkTimer.current);
      checkTimer.current = setTimeout(async () => {
        const result = await ipc.content.validateEntry({
          projectPath: project.path,
          collection: name,
          data: next.data,
        });
        setIssues(result.ok ? asValidateIssues(result.value?.issues) : []);
      }, CHECK_DELAY);
    },
    [save, project.path, name]
  );

  useEffect(
    () => () => {
      if (saveTimer.current != null) clearTimeout(saveTimer.current);
    },
    []
  );

  const ctx = useMemo<FieldCtx>(
    () => ({
      projectPath: project.path,
      baseDir: entry ? dirOf(entry.file) : '',
      parsed: !!state?.parsed,
      parserNote: state?.parserNote,
      expanded,
      expand: (key: string) => setExpanded((s) => new Set(s).add(key)),
      // Whether a path exists in the record the file holds, which is how a
      // field invented by a parser is told apart from one that is simply empty.
      inFile: (path: FieldPath) => {
        let node: unknown = entry?.data;
        for (const key of path) {
          if (typeof key === 'number') {
            if (!Array.isArray(node) || key < 0 || key >= node.length) return false;
            node = node[key];
            continue;
          }
          if (!isPlainObject(node) || !(key in node)) return false;
          node = node[key];
        }
        return true;
      },
      issueAt: (path: FieldPath) => {
        const found = issues.find(
          (i) => i.path.length === path.length && i.path.every((p, x) => String(p) === String(path[x]))
        );
        return found ? found.message : null;
      },
    }),
    [project.path, entry, state, expanded, issues]
  );

  const formIssues = issues.filter(
    (issue) => !issue.path.length || !(shape.fields || []).some((f) => f.key === issue.path[0])
  );

  if (!state) return <div className={`cms-view ${hidden ? 'hidden' : ''}`} />;

  const readOnly = state.readOnly;
  const canCreateEntries = state.collection?.loader?.['kind'] === 'glob';

  const handleCreateEntry = async () => {
    try {
      const result = await ipc.content.createEntry({ projectPath: project.path, name });
      if (!result.ok) throw new Error(result.error.message);
      pendingCreateId.current = result.value.id;
      await load();
    } catch (err) {
      showToast?.(cleanMessage(err), 'error');
    }
  };

  const handleDeleteEntry = async () => {
    if (!entry) return;
    const deletedSel = sel;
    const title = entry.title ?? entry.id;
    const confirmed = await confirmDialog({
      title: `Move "${title}" to Trash?`,
      confirmLabel: 'Move to Trash',
      danger: true,
    });
    if (!confirmed) return;
    try {
      const result = await ipc.content.deleteEntry({ projectPath: project.path, entryFile: entry.file });
      if (!result.ok) throw new Error(result.error.message);
      setState((s) => {
        if (!s) return s;
        const next = (s.entries || []).filter((_, i) => i !== deletedSel);
        return { ...s, entries: next };
      });
      setSel(Math.min(deletedSel, Math.max(0, entries.length - 2)));
      onSaved?.();
      listRef.current?.focus();
    } catch (err) {
      showToast?.(cleanMessage(err), 'error');
    }
  };

  return (
    <div className={`cms-view content-view ${hidden ? 'hidden' : ''}`}>
      <div className="cms-items">
        <div className="cms-items-head">
          <span className="cms-items-title">{labelize(name)}</span>
          <span className="content-count">{entries.length}</span>
          {!readOnly && canCreateEntries && (
            <button className="ghost cms-create-entry" title="New entry" aria-label="New entry" onClick={handleCreateEntry}>
              <PlusIcon size={12} />
            </button>
          )}
        </div>
        {entries.length > 7 && (
          <div className="cms-search">
            <input value={query} placeholder="Search entries" aria-label="Search entries" onChange={(e) => setQuery(e.target.value)} />
          </div>
        )}
        <div
          ref={listRef}
          className="cms-item-list"
          role="listbox"
          aria-label={`${labelize(name)} entries`}
          aria-activedescendant={entry ? `cms-entry-${entry.id}` : undefined}
          tabIndex={filtered.length ? 0 : undefined}
          onKeyDown={(e) => {
            if (!filtered.length) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              const next = filtered.findIndex(({ index }) => index > sel);
              const nextItem = next >= 0 ? filtered[next] : null;
              if (nextItem) setSel(nextItem.index);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              const prev = [...filtered].reverse().find(({ index }) => index < sel);
              if (prev) setSel(prev.index);
            }
          }}
        >
          {filtered.map(({ entry: row, index }) => (
            <div
              key={row.id}
              id={`cms-entry-${row.id}`}
              role="option"
              aria-selected={index === sel}
              className={`cms-item ${index === sel ? 'on' : ''}`}
              onClick={() => setSel(index)}
            >
              <span className="cms-item-title">{row.title}</span>
              <ChevronRightIcon size={10} />
            </div>
          ))}
          {!entries.length && (
            <div className="props-empty">
              {readOnly ? 'Nothing to show — this collection is built, not stored.' : 'No entries yet.'}
            </div>
          )}
        </div>
      </div>

      <div className="cms-detail">
        <div className="cms-detail-head">
          <button className="ghost cms-back" title="Close" aria-label="Close" onClick={onClose}>
            <CloseIcon size={13} />
          </button>
          <span className="cms-detail-title">{entry ? entry.title : labelize(name)}</span>
          <span className={`cms-saved ${saved ? 'on' : ''}`} aria-live="polite" aria-atomic="true">
            <CheckIcon size={11} /> {saved ? 'Saved' : ''}
          </span>
          {entry && !readOnly && (
            <button
              className="ghost content-id"
              title="The id other entries point at"
              onClick={() => setRename({ to: entry.id, plan: null, error: null })}
            >
              {entry.id}
            </button>
          )}
          {entry && !readOnly && canCreateEntries && (
            <button className="ghost danger" title="Move to Trash" aria-label="Move to Trash" onClick={handleDeleteEntry}>
              <TrashIcon size={13} />
            </button>
          )}
          <span className="cms-detail-path">{entry ? entry.file : state.collection?.loader?.file || ''}</span>
        </div>

        <div className="cms-detail-body">
          {readOnly && (
            <div className="content-banner">
              <HideIcon size={12} />
              <span>{state.reason}</span>
            </div>
          )}
          {state.parserNote && (
            <div className="content-banner soft">
              <HelpCircleIcon size={12} />
              <span>{state.parserNote}</span>
            </div>
          )}
          {state.idNote && (
            <div className="content-banner soft">
              <HelpCircleIcon size={12} />
              <span>{state.idNote}</span>
            </div>
          )}
          {state.collection?.error && <div className="cms-error">{state.collection.error}</div>}

          {rename && entry && (
            <div className="content-rename" role="region" aria-label="Rename entry">
              <div className="content-rename-row">
                <label htmlFor="content-rename-id">Id</label>
                <input
                  ref={renameInputRef}
                  id="content-rename-id"
                  autoFocus
                  value={rename.to}
                  spellCheck={false}
                  onChange={(e) => setRename({ ...rename, to: e.target.value, plan: null, error: null })}
                />
                <button
                  className="ghost"
                  disabled={!rename.to.trim() || rename.to === entry.id}
                  onClick={async () => {
                    try {
                      const planResult = await ipc.content.renamePlan({
                        projectPath: project.path,
                        name,
                        from: entry.id,
                        to: rename.to.trim(),
                      });
                      if (!planResult.ok) throw new Error(planResult.error.message);
                      setRename({ ...rename, plan: asRenamePlan(planResult.value), error: null });
                    } catch (err) {
                      setRename({ ...rename, plan: null, error: cleanMessage(err) });
                    }
                  }}
                >
                  Check
                </button>
                <button className="ghost" onClick={() => setRename(null)}>
                  Cancel
                </button>
              </div>
              {rename.error && <div className="content-issue">{rename.error}</div>}
              {rename.plan && (
                <div className="content-rename-plan">
                  <div>
                    {rename.plan.move.kind === 'file'
                      ? `The file becomes ${rename.plan.move.to}.`
                      : rename.plan.move.kind === 'generated'
                        ? rename.plan.move.note
                        : 'The id is written inside its data file.'}
                  </div>
                  <div>
                    {rename.plan.pointers.length === 0
                      ? 'Nothing else points at this entry.'
                      : `${rename.plan.pointers.length} reference${rename.plan.pointers.length === 1 ? '' : 's'} will be updated:`}
                  </div>
                  {rename.plan.pointers.slice(0, 12).map((p, i) => (
                    <div key={i} className="content-pointer">
                      {p.collection} › {p.entryTitle} › {p.path.join('.')}
                    </div>
                  ))}
                  {rename.plan.pointers.length > 12 && (
                    <div className="content-pointer">and {rename.plan.pointers.length - 12} more</div>
                  )}
                  {!!rename.plan.imageEdits?.length && (
                    <div>
                      {rename.plan.imageEdits.length} image path
                      {rename.plan.imageEdits.length === 1 ? '' : 's'} rewritten for the new folder.
                    </div>
                  )}
                  <button
                    className="primary"
                    onClick={async () => {
                      try {
                        {
                          const renameResult = await ipc.content.renameEntry({
                            projectPath: project.path,
                            name,
                            from: entry.id,
                            to: rename.to.trim(),
                          });
                          if (!renameResult.ok) throw new Error(renameResult.error.message);
                        }
                        setRename(null);
                        await load();
                        onSaved?.();
                      } catch (err) {
                        setRename({ ...rename, error: cleanMessage(err) });
                      }
                    }}
                  >
                    Rename and update {rename.plan.pointers.length} pointer
                    {rename.plan.pointers.length === 1 ? '' : 's'}
                  </button>
                </div>
              )}
            </div>
          )}

          {formIssues.length > 0 && (
            <div className="cms-error">
              {formIssues.map((issue, i) => (
                <div key={i}>
                  {issue.path.length ? `${issue.path.join(' › ')}: ` : ''}
                  {issue.message}
                </div>
              ))}
            </div>
          )}

          {entry && (
            <div className="cms-card">
              <h3>{shape.freeform ? 'Frontmatter' : 'Fields'}</h3>
              {shape.union ? (
                <UnionField
                  field={shape.union}
                  value={data}
                  ctx={ctx}
                  path={[]}
                  onChange={(v) => change({ data: v, body })}
                />
              ) : (
                (shape.freeform ? freeformFields : shape.fields).map((field) => {
                  const fk = fieldKey(field);
                  return (
                    <FieldRow
                      key={fk}
                      field={field}
                      value={isPlainObject(data) ? data[fk] : undefined}
                      ctx={ctx}
                      path={[fk]}
                      onChange={(v) =>
                        change({
                          data:
                            v === undefined
                              ? omit(isPlainObject(data) ? data : {}, fk)
                              : { ...(isPlainObject(data) ? data : {}), [fk]: v },
                          body,
                        })
                      }
                    />
                  );
                })
              )}
              {!shape.union && !shape.fields.length && !freeformFields.length && (
                <div className="props-empty">This collection has no fields.</div>
              )}
            </div>
          )}

          {entry?.hasBody && (
            <div className="cms-card">
              <h3>Body</h3>
              <div className="content-body-note">
                Markdown, written to the file exactly as it is typed here.
              </div>
              {/* The body is the one field that is a document rather than a
                  value: headings, fences, links, and in an .mdx file a run of
                  imports and components. Keyed by entry so switching one does
                  not carry the previous body's undo history over. */}
              <div className="content-body-editor">
                <CodeEditor
                  key={entry.rel || entry.id}
                  language="markdown"
                  value={asDisplayString(body)}
                  onChange={(text: string) => change({ data, body: text })}
                />
              </div>
            </div>
          )}

          {!entry && !readOnly && <div className="props-empty">Select an entry to edit it.</div>}
        </div>
      </div>
    </div>
  );
}
