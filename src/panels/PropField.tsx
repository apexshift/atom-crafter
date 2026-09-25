import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import Select from '../ui/Select.jsx';
import AutoTextarea from '../ui/AutoTextarea.jsx';
import PropDocHint from '../ui/PropDocHint.jsx';
import ClassInput from '../ui/ClassInput.jsx';
import ListField from './ListField.jsx';
import { arrayItems } from '../arrayValue.js';
import StyleEditor, { collapseDeclarations } from '../ui/StyleEditor.jsx';
import ExprInput from '../ui/ExprInput.jsx';
import AssetField from '../ui/AssetField.jsx';
import { looksLikeAssetPath, mediaKindFor } from '../ui/AssetThumb.jsx';
import { findImportOf } from '../dataSuggest.js';
import LinkField, { type LinkFieldContext } from '../ui/LinkField.jsx';
import { partsFromValue, valueFromParts } from '../bindings.js';
import { ipc } from '../ipc';
import {
  BindField,
  BindHandle,
  FieldDataPicker,
  SourceEditButton,
  referencedName,
  isPropValue,
  type BindCtx,
  type DataCtx,
  type PropValue,
} from './propBindings.tsx';
import { ObjectAttrsField, parseObjectLiteral, serializeObjectLiteral, type AttrValue } from './propAttributes.tsx';
import {
  ResetIcon,
  FieldNumberIcon,
  ComponentPropertiesIcon,
  VariableTextSizeIcon,
  FieldSwitchIcon,
  SlotIcon,
  CodeIcon,
  ChevronDownIcon,
  BracesIcon,
  CornerIcon,
} from '../icons/index.ts';

const noLabelActivation = (event: ReactMouseEvent) => event.preventDefault();

// A field's schema, as much of it as this panel reads. Every prop kind adds
// its own optional slice — `options`/`numeric` for enums, `min`/`max`/`step`
// for numbers — so one field can be any of them depending on `type`.
export interface FieldSpec {
  name: string;
  type?: 'number' | 'boolean' | 'enum' | 'code' | 'style' | 'attrs' | 'string' | 'other' | 'slot' | string;
  doc?: string;
  hint?: string;
  default?: unknown;
  numeric?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  minExclusive?: boolean;
  maxExclusive?: boolean;
}

// The reset/unbind menu opens flush against the label, with no width to
// compute; the data picker (FieldDataPicker, from propBindings.tsx) opens
// against the field itself and always sizes to it.
interface LabelMenuPos {
  left: number;
  top: number;
}
interface PopupPos extends LabelMenuPos {
  width: number;
}

interface AssetCtx {
  projectPath?: string;
  filePath?: string;
  nodeName?: string;
  srcKind?: 'svg' | 'public' | string | null;
  srcDims?: { w?: number; h?: number } | null;
  siblingProps?: Record<string, AttrValue | undefined>;
  onPickAsset?: (name: string, picked: unknown) => void;
  onPickDimensions?: (name: string, size: { w: number; h: number }) => void;
  onSrcDimensions?: (size: { w?: number; h?: number } | null) => void;
}

// Does this prop name end in the word "href"? Splits camelCase, kebab and
// snake alike, so `buttonHref`, `cta-href` and plain `href` all say yes while
// `hrefLabel` says no.
function isHrefName(name: string): boolean {
  const words = String(name)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return words[words.length - 1] === 'href';
}

// Files an import can name that are pictures rather than code.
const MEDIA_IMPORT_RE =
  /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|mp4|webm|mov|m4v|ogg|mp3|wav)(\?.*)?$/i;

// The image an expression is bound to, if it is one: `hero` and `hero.src`
// both point at whatever `hero` was imported from. Returns null for any other
// expression, which then edits as code.
export function assetImportOf(
  expr: string | undefined,
  frontmatter: string | undefined,
): { ident: string; spec: string } | null {
  const m = String(expr ?? '')
    .trim()
    .match(/^([A-Za-z_$][\w$]*)(?:\.src)?$/);
  if (!m || !frontmatter) return null;
  const imp = findImportOf(frontmatter, m[1]);
  if (!imp || !MEDIA_IMPORT_RE.test(imp.spec)) return null;
  return { ident: m[1], spec: imp.spec };
}

// The asset card for an imported image. The import specifier is resolved to a
// real file so the card can show it; picking a new one goes through the host,
// which rewrites the import rather than the value.
function AssetImportField({
  binding,
  name,
  assetCtx,
  onChange,
}: {
  binding: { ident: string; spec: string };
  name: string;
  assetCtx: AssetCtx;
  onChange: (value: PropValue | undefined, immediate?: boolean) => void;
}) {
  const [rel, setRel] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setRel(null);
    ipc.src
      .resolvePath({
        projectPath: assetCtx.projectPath || '',
        fromFile: assetCtx.filePath || '',
        spec: binding.spec,
      })
      .then((r) => live && setRel(r.ok && r.value?.ok ? r.value.rel ?? null : null));
    return () => {
      live = false;
    };
  }, [binding.spec, assetCtx.projectPath, assetCtx.filePath]);

  return (
    <AssetField
      value=""
      srcRel={rel ?? undefined}
      mediaKind={/\.(mp4|webm|mov|m4v)$/i.test(binding.spec) ? 'video' : 'image'}
      initialMode="asset"
      plainLabel="URL"
      projectPath={assetCtx.projectPath}
      onChange={(v, immediate) =>
        v === '' ? onChange(undefined, immediate) : onChange({ type: 'string', value: v }, immediate)
      }
      onPickEntry={assetCtx.onPickAsset ? (picked) => assetCtx.onPickAsset?.(name, picked) : undefined}
      onDimensions={(d) => assetCtx.onPickDimensions?.(name, d)}
      onCurrentDimensions={(d) => /^src$/i.test(name) && assetCtx.onSrcDimensions?.(d)}
    />
  );
}

// A prop value that holds JavaScript. It's code, so it's highlighted; and
// when it names something with a definition — here or in another file — the
// pencil goes straight to it. Changing the three words in `const
// rotatingWords = […]` is part of the same thought as pointing the prop at
// it, and shouldn't mean hunting for the file.
function ExprValueField({
  value,
  placeholder,
  dataCtx,
  onChange,
}: {
  value: string;
  placeholder?: string;
  dataCtx: DataCtx;
  onChange: (value: PropValue, immediate?: boolean) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const name = referencedName(value);

  return (
    <div className="prop-expr-row" ref={wrapRef}>
      <ExprInput
        value={value}
        syncValue={value}
        // Empty when nothing is known, like every other field. The old
        // generic "expression" described the input format, not the fallback,
        // and in a column of placeholders that all name real values it read as
        // if the value itself were the word.
        placeholder={placeholder || ''}
        onChange={(v) => onChange({ type: 'expr', value: v })}
        onCommit={(v) => v !== value && onChange({ type: 'expr', value: v }, true)}
      />
      <SourceEditButton name={name} dataCtx={dataCtx} anchorRef={wrapRef} />
    </div>
  );
}

// Whether a prop name says "this holds a file". Read as words, so the LAST one
// decides: `image` and `ogImage` are pictures, `imageAlt` and `imageClass` are
// not. A name alone is the only signal available — the type is just `string`.
const MEDIA_WORDS = new Set([
  'src', 'image', 'poster', 'icon', 'logo', 'avatar', 'thumb', 'thumbnail',
  'photo', 'banner', 'cover', 'video', 'audio',
]);
function mediaWord(name: string | undefined): string {
  const words = String(name || '')
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .trim()
    .split(/\s+/);
  return words[words.length - 1] || '';
}
function isMediaName(name: string | undefined): boolean {
  return MEDIA_WORDS.has(mediaWord(name));
}

// "1–12, whole numbers" — what a bounded number field will take, on hover.
// The doc comment says it too, but that's behind the ? and reads as prose.
function boundsHint(field: FieldSpec): string | undefined {
  const { min, max, step, minExclusive, maxExclusive } = field;
  const parts: string[] = [];
  if (min !== undefined && max !== undefined) {
    parts.push(`${minExclusive ? '>' : ''}${min}–${maxExclusive ? '<' : ''}${max}`);
  } else if (min !== undefined) {
    parts.push(minExclusive ? `greater than ${min}` : `${min} or more`);
  } else if (max !== undefined) {
    parts.push(maxExclusive ? `less than ${max}` : `${max} or less`);
  }
  if (step === 1) parts.push('whole numbers');
  else if (step !== undefined) parts.push(`steps of ${step}`);
  return parts.length ? `Accepts ${parts.join(', ')}` : undefined;
}

// Every field with a control of its own — a toggle, an options list, a link or
// asset picker — can also hold a binding instead: `overlap={overlap}` passes a
// parent prop straight through, `title={post.data.title}` reads a CMS entry.
// No control can show one of those, so the field switches to a plain
// expression input for them. These three decide when that happens and how a
// value crosses between the two.

// Whether this value is a binding rather than something the control can show.
// "Is it an expression" is the wrong question: booleans, numbers and numeric
// unions are ALL written as expressions (`cols={3}`), and each of those is
// exactly what its own control puts there.
function isBoundValue(field: FieldSpec, value: PropValue | undefined): boolean {
  if (!value || value.type !== 'expr') return false;
  const src = String(value.value).trim();
  if (field.type === 'boolean') return !/^(true|false)$/.test(src);
  if (field.type === 'number') return !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(src);
  if (field.type === 'enum') return !(field.options || []).includes(src);
  // A list of plain items is a list, and the list control writes exactly that.
  // Anything else an array prop can hold — a name, a spread, an object per item
  // — is a program, and the code editor is the only field that can show one.
  if (field.type === 'code') return arrayItems(src) === null;
  return true;
}

// The way back. An expression the control could have written itself survives
// as a value; anything else WAS the binding, so dropping it drops the prop and
// the component's default applies again — better than leaving markup the field
// on screen no longer shows.
function valueFromExpr(field: FieldSpec, raw: string | undefined): PropValue | undefined {
  const src = String(raw ?? '').trim();
  const quoted = src.match(/^(['"])((?:[^\\]|\\.)*)\1$/);
  if (quoted) {
    if (field.type === 'boolean' || field.type === 'number') return undefined;
    const text = quoted[2].replace(/\\n/g, '\n').replace(/\\(['"\\])/g, '$1');
    return field.type === 'enum' && !(field.options || []).includes(text)
      ? undefined
      : { type: 'string', value: text };
  }
  if (field.type === 'boolean') return /^(true|false)$/.test(src) ? { type: 'expr', value: src } : undefined;
  if (field.type === 'number')
    return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(src) ? { type: 'expr', value: src } : undefined;
  if (field.type === 'enum')
    return (field.options || []).includes(src)
      ? { type: field.numeric ? 'expr' : 'string', value: src }
      : undefined;
  // An array of plain items survives the trip: the list can show it, so going
  // back to the control keeps the value rather than dropping the prop.
  if (field.type === 'code' && arrayItems(src)) return { type: 'expr', value: src };
  return undefined;
}

// What the toggle offers to go back to, named as what's on screen rather than
// as a type — "Use the toggle" beats "switch to boolean".
function controlWord(field: FieldSpec): string {
  if (field.type === 'boolean') return 'toggle';
  if (field.type === 'code') return 'list';
  if (field.type === 'enum' && field.options?.length) return 'options list';
  if (field.type === 'style') return 'CSS editor';
  if (isMediaName(field.name)) return 'asset picker';
  if (isHrefName(field.name)) return 'link settings';
  return 'normal field';
}

// Two choices, side by side, with the chip sliding between them. Used for
// booleans and for any two-option enum: a dropdown to pick between exactly two
// things costs a click to see what the other one even is, and this shows both
// at once.
function SegSwitch<T>({
  options,
  current,
  onPick,
}: {
  options: { value: T; label: string }[];
  current: T;
  onPick: (value: T) => void;
}) {
  const at = options.findIndex((o) => o.value === current);
  return (
    <div className={`bool-seg ${at === 1 ? 'is-second' : 'is-first'}`} role="group">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          className={o.value === current ? 'on' : ''}
          aria-pressed={o.value === current}
          title={o.label}
          onClick={() => onPick(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PropField({
  field,
  /** What this prop falls back to under the union branch now in force. */
  branchDefault,
  value,
  /** The node this field is editing — a different one resets the custom
      switch, since the same component instance edits both. */
  nodeKey,
  /** In-scope data at the selection, for the binding menu. */
  bindCtx,
  slotOptions,
  projectClasses,
  assetCtx,
  linkContext,
  dataCtx,
  onChange,
}: {
  field: FieldSpec;
  branchDefault?: unknown;
  value?: PropValue;
  nodeKey?: unknown;
  bindCtx: BindCtx;
  slotOptions?: string[];
  projectClasses?: string[];
  assetCtx?: AssetCtx;
  linkContext?: LinkFieldContext;
  dataCtx: DataCtx;
  onChange: (value: PropValue | undefined, commit?: boolean) => void;
}) {
  // A sibling prop as a plain number, or null when it's unset or an
  // expression we can't evaluate ({heroWidth}).
  const siblingNumber = (propName: string): number | null => {
    const v = assetCtx?.siblingProps?.[propName];
    if (!v || v.type === 'bare') return null;
    const n = parseFloat(v.value);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  // What an empty field falls back to, most concrete first:
  //   the literal default the component declares  (picture = false)
  //   the source image's own size                 (width/height of the asset)
  //   the behaviour its docs describe             ("inferred")
  // Blank when the component says nothing — better than implying a value that
  // isn't there.
  const placeholderFor = (field: FieldSpec): string => {
    if (field.default !== undefined) return String(field.default);
    if (branchDefault !== undefined) return String(branchDefault);
    const dims = assetCtx?.srcDims;
    if (dims) {
      const isW = /^width$/i.test(field.name);
      const isH = /^height$/i.test(field.name);
      if ((isW || isH) && dims.w && dims.h) {
        // Setting one dimension makes the other follow the source's aspect
        // ratio — that, not the asset's own size, is what leaving this field
        // empty now means.
        const other = siblingNumber(isW ? 'height' : 'width');
        if (other) {
          const ratio = isW ? dims.w / dims.h : dims.h / dims.w;
          return String(Math.round(other * ratio));
        }
      }
      if (isW && dims.w) return String(dims.w);
      if (isH && dims.h) return String(dims.h);
    }
    return field.hint || '';
  };

  const { name, type } = field;
  const isSet = value !== undefined;
  const [menuPos, setMenuPos] = useState<LabelMenuPos | null>(null);
  // The last value a bounded number field accepted, so a rejected one has
  // somewhere to go back to.
  const lastGoodRef = useRef('');

  // Whether this field is showing a plain expression instead of its own
  // control. A value that already IS a binding opens that way on its own;
  // `custom` is the manual switch, for putting a binding where there isn't one
  // yet — the control has no way to write `overlap={overlap}`.
  const [custom, setCustom] = useState(false);
  // Captures the committed value when a Select preview session opens, so we can
  // revert if the user closes without picking (onPreview(null)).
  const selectPreviewOriginRef = useRef<string | null>(null);
  // The data picker this field's handle opens, and the way into the value
  // field's caret once something is chosen.
  const [insertAt, setInsertAt] = useState<PopupPos | null>(null);
  const bindApiRef = useRef<{ insert: (path: string) => void } | null>(null);
  // The same field component edits the next node's prop of this name, so the
  // switch has to go back to what THAT value is.
  useEffect(() => setCustom(false), [nodeKey, name]);
  // Attribute rows edit as name/value pairs, and `slot` names one of the
  // parent's slots, which is markup rather than data — neither has anything to
  // bind to.
  //
  // A code prop does. It was excluded on the grounds that it is already an
  // expression and so has no control to switch away from, which is true and
  // beside the point: `headings` passed straight through from the frontmatter
  // is the same binding as `previous` next to it, and showing one as a chip
  // and the other as raw text made the pair look like different things. What
  // it holds still decides — a name or a path chips, and anything a field of
  // chips cannot hold honestly (`items.filter(Boolean)`, a call) keeps the code
  // editor exactly as before.
  const bindable = type !== 'attrs' && name !== 'slot';
  const str = value ? value.value : '';
  const assetBinding = assetImportOf(str, dataCtx?.imports);
  // `src={hero}` is an expression, but it's the one expression a picker can
  // show and replace — that card stays rather than dropping to raw code.
  const shownAsAsset =
    value?.type === 'expr' && assetBinding && assetCtx?.projectPath && assetCtx?.filePath;
  const showExpr = bindable && (custom || (isBoundValue(field, value) && !shownAsAsset));

  // Props that only mean something while Astro is actually processing the
  // image. Set one against a source it passes through and nothing happens —
  // the component can warn once it renders, the panel can say so up front.
  const reason =
    !/^(quality|format|formats|fallbackFormat|densities|widths|sizes)$/i.test(name) ||
    !assetCtx?.srcKind
      ? null
      : assetCtx.srcKind === 'svg'
        ? 'SVG sources are passed through unoptimized, so this has no effect.'
        : assetCtx.srcKind === 'public'
          ? 'Files in public/ are served as-is — import from src/assets to optimize.'
          : null;

  // Nothing to offer, so don't: the field is gone for this source. One that
  // already carries a value stays, flagged — it's in the markup either way,
  // and hiding it would leave a prop the component ignores with no way to
  // reach it from here.
  if (reason && !isSet) return null;

  const reset = () => {
    setMenuPos(null);
    onChange(undefined, true);
  };

  const fromCustom = () => {
    setCustom(false);
    if (value?.type === 'expr') onChange(valueFromExpr(field, value.value), true);
  };

  const onLabelClick = (e: ReactMouseEvent<HTMLSpanElement>) => {
    // A field switched to a value has something to offer even before anything
    // is set: the way back to its control.
    if (!isSet && !showExpr) return;
    if (e.altKey) {
      reset();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setMenuPos({ left: rect.left, top: rect.bottom + 4 });
  };

  const pill = (
    <span
      className={`prop-label${isSet ? ' set' : ''}`}
      title={isSet ? '⌥-click to reset to default' : showExpr ? 'Click for options' : undefined}
      onClick={onLabelClick}
    >
      {type === 'number' && <FieldNumberIcon size={12} className="prop-label-icon" />}
      {type === 'boolean' && <FieldSwitchIcon size={12} className="prop-label-icon" />}
      {type === 'enum' && <ComponentPropertiesIcon size={12} className="prop-label-icon" />}
      {type === 'attrs' && <BracesIcon size={12} className="prop-label-icon" />}
      {(type === 'code' || type === 'style') && <CodeIcon size={12} className="prop-label-icon" />}
      {(type === 'slot' || name === 'slot') && (
        <SlotIcon size={12} className="prop-label-icon" />
      )}
      {(type === 'string' || type === 'other') && name !== 'slot' && (
        <VariableTextSizeIcon size={12} className="prop-label-icon" />
      )}
      {name}
    </span>
  );
  const menu = menuPos && (
    <ResetMenu
      pos={menuPos}
      onReset={reset}
      // Only while the field is showing a value instead of its own control —
      // it is the way back, and there is nothing to go back FROM otherwise.
      onUnbind={showExpr ? fromCustom : null}
      unbindLabel={`Use the ${controlWord(field)}`}
      onClose={() => setMenuPos(null)}
    />
  );
  const labelEl = (
    <label onClick={noLabelActivation}>
      {pill}
      {/* The prop's own documentation — the comment above it in the
          component's `interface Props`. */}
      <PropDocHint text={field.doc} />
      {reason && (
        <span className="prop-inert" title={reason}>
          ignored
        </span>
      )}
      {/* The way between the field's own control and an expression, both ways,
          in the one place a field's name already is. Some values a control
          cannot hold — `href={page.url}` is not a link setting — and until this
          existed the only way in was to pick data, which is a value rather than
          the code somebody had in mind. */}
      {bindable && (
        <button
          type="button"
          className={`prop-expr-toggle${showExpr ? ' on' : ''}`}
          title={showExpr ? `Use the ${controlWord(field)}` : 'Write an expression'}
          aria-pressed={showExpr}
          aria-label="Write an expression"
          onClick={() => (showExpr ? fromCustom() : setCustom(true))}
        >
          <BracesIcon size={12} />
        </button>
      )}
      {bindable && (
        <BindHandle
          active={!!insertAt}
          onOpen={(host) => {
            if (insertAt) {
              setInsertAt(null);
              return;
            }
            const r = host?.getBoundingClientRect();
            if (!r) return;
            setInsertAt({
              left: r.left,
              top: Math.min(r.bottom + 4, Math.max(60, window.innerHeight - 340)),
              width: Math.max(r.width, 240),
            });
          }}
        />
      )}
      {menu}
    </label>
  );

  const pickerEl = insertAt && (
    <FieldDataPicker
      pos={insertAt}
      bindCtx={bindCtx}
      current={showExpr ? null : undefined}
      onPick={(path) => {
        setInsertAt(null);
        // Into the value field's caret when there is one — so a chip can land
        // beside text already typed. Otherwise this is the field's first
        // binding, and choosing one is what turns the control into a value.
        if (bindApiRef.current?.insert) {
          bindApiRef.current.insert(path);
          return;
        }
        setCustom(true);
        // Text already typed is kept and the chip goes after it — inserting
        // data into "Read more about " should not throw the sentence away. A
        // control's value can't be joined to anything (`true` and a binding is
        // not a value), so those are replaced.
        const numeric =
          type === 'number' || type === 'boolean' || (type === 'enum' && field.numeric);
        const keep = numeric || type === 'enum' ? null : partsFromValue(value);
        const next = keep?.length ? [...keep, { expr: path }] : [{ expr: path }];
        const result = valueFromParts(next, { numeric });
        onChange(isPropValue(result) ? result : undefined, true);
      }}
      onClose={() => setInsertAt(null)}
    />
  );
  // Carried with the label so every kind of field gets one, wherever its own
  // branch returns. The popup is fixed, so where it sits in the DOM is moot.
  const label = (
    <>
      {labelEl}
      {pickerEl}
    </>
  );

  // A binding is code, so it edits as code: no toggle, dropdown or picker can
  // show `post.data.title`, let alone let you change it.
  if (showExpr) {
    return (
      <div className="props-field">
        {label}
        <BindField
          value={value}
          field={field}
          apiRef={bindApiRef}
          placeholder={placeholderFor(field)}
          bindCtx={bindCtx}
          dataCtx={dataCtx}
          onChange={(v, immediate) => {
            // Editing holds the field open: clearing a binding on the way to
            // another one shouldn't snap the control back mid-edit. An empty
            // value unsets the prop and leaves the field where it is.
            setCustom(true);
            onChange(v, immediate);
          }}
        />
      </div>
    );
  }

  // Inline CSS. A declaration list, not a string, so it gets the same little
  // CSS editor the Attributes popover uses — and its own field, since every
  // element has one. An {expression} value falls through to the plain input
  // below: that's JavaScript, and the CSS mode would mangle it.
  if (type === 'style' && (!isSet || value.type === 'string')) {
    return (
      <div className="props-field">
        {label}
        <StyleEditor
          value={value?.value || ''}
          placeholder="color: red;"
          onChange={(text) => {
            const flat = collapseDeclarations(text);
            // Nothing left in it means no attribute at all — an element never
            // asked for an empty style="" and shouldn't carry one.
            if (!flat) onChange(undefined, true);
            else onChange({ type: 'string', value: flat }, false);
          }}
        />
      </div>
    );
  }

  // Attributes-object props (containerAttrs etc.) edit as name/value rows.
  if (type === 'attrs') {
    const src = value?.type === 'expr' ? value.value : null;
    const entries =
      src != null
        ? parseObjectLiteral(src)
        : parseObjectLiteral(typeof field.default === 'string' ? field.default : '{}') ?? [];
    if (entries) {
      return (
        <ObjectAttrsField
          pill={pill}
          menu={menu}
          entries={entries}
          bindCtx={bindCtx}
          projectPath={assetCtx?.projectPath}
          onCommit={(next) =>
            next.length
              ? onChange({ type: 'expr', value: serializeObjectLiteral(next) }, true)
              : onChange(undefined, true)
          }
        />
      );
    }
    // Unparsable (nested objects, spreads) — fall through to the generic
    // expression field below.
  }

  // Class-list props edit as tags with project-wide class autocomplete.
  if (
    /class(es)?$/i.test(name) &&
    name !== 'slot' &&
    (type === 'string' || type === 'other') &&
    value?.type !== 'expr'
  ) {
    return (
      <div className="props-field">
        {label}
        <ClassInput
          value={value?.value || ''}
          suggestions={projectClasses || []}
          onChange={(v, immediate) =>
            v.trim()
              ? onChange({ type: 'string', value: v }, immediate)
              : onChange(undefined, true)
          }
        />
      </div>
    );
  }

  // The slot attribute picks which of the parent component's slots this node
  // fills. Unset = the default slot.
  if (name === 'slot' && Array.isArray(slotOptions) && slotOptions.length) {
    const raw = value?.value;
    const named = slotOptions.filter((s) => s !== 'default');
    // Keep an out-of-list current value selectable rather than losing it.
    const opts = [
      { value: '', label: 'default', dim: true },
      ...(raw && raw !== 'default' && !named.includes(raw) ? [{ value: raw, label: raw }] : []),
      ...named.map((s) => ({ value: s, label: s })),
    ];
    const slotVal = raw && raw !== 'default' ? raw : '';
    return (
      <div className="props-field">
        {label}
        <Select
          value={slotVal}
          options={opts}
          onChange={(v) => {
            selectPreviewOriginRef.current = null;
            v === '' ? onChange(undefined, true) : onChange({ type: 'string', value: v }, true);
          }}
          onPreview={(v) => {
            if (v === null) {
              const orig = selectPreviewOriginRef.current;
              selectPreviewOriginRef.current = null;
              if (orig !== null) {
                orig === '' ? onChange(undefined, true) : onChange({ type: 'string', value: orig }, true);
              }
            } else {
              if (selectPreviewOriginRef.current === null) selectPreviewOriginRef.current = slotVal;
              v === '' ? onChange(undefined, true) : onChange({ type: 'string', value: v }, true);
            }
          }}
        />
      </div>
    );
  }

  if (type === 'enum' && field.options?.length) {
    const defaultStr = field.default !== undefined ? String(field.default) : undefined;
    const raw = value?.value;
    // Exactly two options, one of them the default: the same shape as a
    // boolean — an either/or with a known resting state — so it reads as one.
    // Only when what's set is one of the two; an out-of-schema value has to
    // stay visible, and the dropdown is the only field that can show it.
    if (
      field.options.length === 2 &&
      defaultStr !== undefined &&
      field.options.includes(defaultStr) &&
      (raw === undefined || field.options.includes(raw))
    ) {
      const current = raw ?? defaultStr;
      return (
        <div className="props-field">
          {label}
          <SegSwitch
            options={field.options.map((o) => ({ value: o, label: o }))}
            current={current}
            onPick={(v) =>
              // Picking the default clears the prop, exactly as the dropdown
              // does — an untouched component stays untouched in the markup.
              v === defaultStr
                ? onChange(undefined, true)
                : onChange({ type: field.numeric ? 'expr' : 'string', value: v }, true)
            }
          />
        </div>
      );
    }
    // The default option is encoded as '' (= prop not set), so an unset prop
    // shows its default as the selected option and picking the default
    // resets the prop rather than writing it out explicitly.
    const cur = raw === undefined || raw === defaultStr ? '' : raw;
    // Keep an out-of-schema current value selectable rather than losing it.
    const opts =
      raw === undefined || field.options.includes(raw)
        ? field.options
        : [raw, ...field.options];
    return (
      <div className="props-field">
        {label}
        <Select
          value={cur}
          // Says what happens when nothing is picked. For a conditional
          // default that's the condition itself — better than naming one of
          // the two answers as if it were the only one.
          placeholder={placeholderFor(field) || '(not set)'}
          options={opts.map((o) => ({ value: o === defaultStr ? '' : o, label: o }))}
          onChange={(v) => {
            selectPreviewOriginRef.current = null;
            v === ''
              ? onChange(undefined, true)
              : onChange({ type: field.numeric ? 'expr' : 'string', value: v }, true);
          }}
          onPreview={(v) => {
            if (v === null) {
              const orig = selectPreviewOriginRef.current;
              selectPreviewOriginRef.current = null;
              if (orig !== null) {
                orig === ''
                  ? onChange(undefined, true)
                  : onChange({ type: field.numeric ? 'expr' : 'string', value: orig }, true);
              }
            } else {
              if (selectPreviewOriginRef.current === null) selectPreviewOriginRef.current = cur;
              v === ''
                ? onChange(undefined, true)
                : onChange({ type: field.numeric ? 'expr' : 'string', value: v }, true);
            }
          }}
        />
      </div>
    );
  }

  if (type === 'boolean') {
    // A checkbox can only say on/off, and a boolean prop has three states:
    // true, false, and unset (= whatever the component defaults to). Two
    // segments say which one is in effect, and picking the default clears the
    // prop rather than writing it out — the same rule the enum dropdown uses,
    // so an untouched component stays untouched in the markup.
    // A boolean that isn't there is false — that's what the component sees for
    // an undeclared default, so false IS the default unless the component says
    // otherwise. Picking it clears the prop instead of writing `x={false}`,
    // which would mark the field set and put `false` in the markup to say what
    // its absence already said.
    const fallback = field.default === undefined ? false : !!field.default;
    const current = value ? value.type !== 'expr' || value.value === 'true' : fallback;
    const choose = (next: boolean) =>
      next === fallback
        ? onChange(undefined, true)
        : onChange({ type: 'expr', value: next ? 'true' : 'false' }, true);
    return (
      <div className="props-field">
        {label}
        <SegSwitch
          options={[
            { value: true, label: 'True' },
            { value: false, label: 'False' },
          ]}
          current={current}
          onPick={choose}
        />
      </div>
    );
  }

  if (type === 'number') {
    const num = value?.type === 'expr' ? value.value : value?.value ?? '';
    // What the component says it will accept (see numberRules): a bound the
    // type can't express, read from the doc comment. Typing stays free — you
    // have to be able to pass through "-" or "1." on the way to a real number
    // — and the check happens when the value is committed, on Enter or on
    // leaving the field.
    const { min, max, step: grain, minExclusive, maxExclusive } = field;
    const bounded = min !== undefined || max !== undefined || grain !== undefined;
    const allows = (n: number) => {
      if (!Number.isFinite(n)) return false;
      if (min !== undefined && (minExclusive ? n <= min : n < min)) return false;
      if (max !== undefined && (maxExclusive ? n >= max : n > max)) return false;
      // Rounded before comparing, or 0.1 + 0.2 fails a step of 0.1.
      if (grain !== undefined && Math.abs(Math.round(n / grain) * grain - n) > 1e-9) return false;
      return true;
    };
    const clamp = (n: number) => {
      let v = n;
      if (grain !== undefined) v = Math.round(v / grain) * grain;
      if (min !== undefined) v = Math.max(v, minExclusive ? min + (grain ?? 1e-6) : min);
      if (max !== undefined) v = Math.min(v, maxExclusive ? max - (grain ?? 1e-6) : max);
      return Math.round(v * 1e6) / 1e6;
    };
    // The last value that was allowed, to fall back to. An empty field is
    // allowed — it means "unset", and the component's own default applies.
    if (num === '' || allows(parseFloat(num))) lastGoodRef.current = num;
    const revertIfRejected = () => {
      if (!bounded || num === '' || allows(parseFloat(num))) return;
      const back = lastGoodRef.current;
      onChange(back === '' ? undefined : { type: 'expr', value: back }, true);
    };
    // One place decides what a step does, so the arrow keys and the buttons
    // can't drift apart. Shift ×10, Option ÷10 — the modifiers the style
    // panel's number fields already use.
    const step = (dir: number, mods: { shiftKey: boolean; altKey: boolean }, from: string) => {
      const size = mods.shiftKey ? 10 : mods.altKey ? 0.1 : 1;
      const cur = parseFloat(from);
      // An empty field steps from the value it is SHOWING — the placeholder is
      // the effective value (the source image's 115, the component's default),
      // so ▲ on a blank width goes to 116, not 1.
      const shown = parseFloat(placeholderFor(field));
      const base = Number.isFinite(cur)
        ? cur
        : Number.isFinite(shown)
          ? shown
          : parseFloat(String(field.default ?? '')) || 0;
      // Round away float noise (e.g. 38.1 + 0.1 = 38.199999…), then keep the
      // result inside what the component accepts — a step is an applied value,
      // so it should never land somewhere the field would reject.
      const next = Math.round((base + dir * size) * 1e6) / 1e6;
      onChange({ type: 'expr', value: String(bounded ? clamp(next) : next) });
    };
    const onStepKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        revertIfRejected();
        return;
      }
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      step(e.key === 'ArrowUp' ? 1 : -1, e, e.currentTarget.value);
    };
    return (
      <div className="props-field">
        {label}
        {/* type=text, not number: the native spinner can't be styled, ignores
            the modifier steps, and its scroll-to-change fires while scrolling
            the panel. inputMode keeps the numeric keypad on touch. */}
        <div className="num-field">
          <input
            type="text"
            inputMode="decimal"
            value={num}
            placeholder={placeholderFor(field)}
            onKeyDown={onStepKey}
            onBlur={revertIfRejected}
            title={boundsHint(field)}
            onChange={(e) =>
              e.target.value === ''
                ? onChange(undefined)
                : onChange({ type: 'expr', value: e.target.value })
            }
          />
          <span className="num-steppers">
            {[1, -1].map((dir) => (
              <button
                key={dir}
                type="button"
                tabIndex={-1}
                aria-label={dir > 0 ? 'Increase' : 'Decrease'}
                title={`${dir > 0 ? 'Increase' : 'Decrease'} — ⇧ by 10, ⌥ by 0.1`}
                onClick={(e) => step(dir, e, num)}
              >
                <ChevronDownIcon size={11} style={dir > 0 ? { transform: 'rotate(180deg)' } : undefined} />
              </button>
            ))}
          </span>
        </div>
      </div>
    );
  }

  // string / other
  // An array/object prop is a JS value, so it edits as code and writes
  // `prop={…}`. Without this a text field writes `densities="[1, 2]"` — a
  // string the component then calls .map on.
  const isExpr = value?.type === 'expr' || (type === 'code' && value?.type !== 'string');

  // href gets the Webflow-style link settings: URL / page / section / email /
  // phone / asset, all compiling down to one href string. Not just the
  // attribute itself: a component that forwards a link namespaces it
  // (`buttonHref`, `ctaHref`), and that's the same value going to the same
  // place. The last word has to BE href, so `hrefLabel` stays a text field.
  if (isHrefName(name) && !isExpr && linkContext && (type === 'string' || type === 'other')) {
    return (
      <div className="props-field">
        {label}
        <LinkField
          value={value}
          context={{ ...linkContext, projectPath: assetCtx?.projectPath }}
          onChange={onChange}
        />
      </div>
    );
  }

  // Media attributes, and any other prop whose value already names a file in
  // public/ (image="/img/hero.png"), get the asset picker.
  const isMediaAttr = isMediaName(name);
  if (!isExpr && assetCtx?.projectPath && (isMediaAttr || looksLikeAssetPath(str))) {
    const nodeName = String(assetCtx.nodeName || '').toLowerCase();
    const mediaKind = looksLikeAssetPath(str)
      ? mediaKindFor(str)
      : /^(poster|image|logo|icon|avatar|thumb|thumbnail|photo|banner|cover)$/.test(mediaWord(name))
        ? 'image'
        : mediaWord(name) === 'video'
          ? 'video'
          : mediaWord(name) === 'audio'
            ? 'audio'
            : nodeName === 'video'
          ? 'video'
          : nodeName === 'audio'
            ? 'audio'
            : ['img', 'source', 'picture', 'image'].includes(nodeName)
              ? 'image'
              : 'asset';
    return (
      <div className="props-field">
        {label}
        <AssetField
          value={str}
          mediaKind={mediaKind}
          // A non-media prop only lands here because its value is an asset
          // path, so open in asset mode; "Text" is the way back out.
          initialMode={isMediaAttr ? undefined : 'asset'}
          plainLabel={isMediaAttr ? 'URL' : 'Text'}
          projectPath={assetCtx.projectPath}
          onChange={(v, immediate) =>
            v === '' ? onChange(undefined, immediate) : onChange({ type: 'string', value: v }, immediate)
          }
          onPickEntry={assetCtx.onPickAsset ? (picked) => assetCtx.onPickAsset?.(name, picked) : undefined}
          onDimensions={(d) => assetCtx.onPickDimensions?.(name, d)}
          onCurrentDimensions={(d) => /^src$/i.test(name) && assetCtx.onSrcDimensions?.(d)}
        />
      </div>
    );
  }

  // An expression bound to an imported image is still an image: `src={hero}`
  // gets the same card and "Choose Image…" a public/ path does, instead of
  // becoming a code field the moment you pick one.
  if (isExpr && assetBinding && assetCtx?.projectPath && assetCtx?.filePath) {
    return (
      <div className="props-field">
        {label}
        <AssetImportField
          binding={assetBinding}
          name={name}
          assetCtx={assetCtx}
          onChange={onChange}
        />
      </div>
    );
  }

  // A prop that takes a list of plain items is a list of rows: drag one to
  // reorder, click one to change it, the bin to drop it. `{}` is the way to the
  // code editor, for the arrays this cannot show and for putting a name where
  // an array was.
  //
  // An unset one shows the empty list rather than a code field: the prop takes
  // items, and the first thing to do with it is add one.
  if (type === 'code' && !showExpr && (value === undefined || arrayItems(str))) {
    return (
      <div className="props-field">
        {label}
        <ListField
          value={str}
          placeholder={placeholderFor(field)}
          onChange={(text, immediate) => onChange({ type: 'expr', value: text }, immediate)}
        />
      </div>
    );
  }

  // An expression value is JavaScript, so it edits as code rather than text.
  if (isExpr) {
    return (
      <div className="props-field">
        {label}
        <ExprValueField
          value={str}
          placeholder={placeholderFor(field)}
          dataCtx={dataCtx}
          onChange={onChange}
        />
      </div>
    );
  }


  const long =
    String(str).length > 48 || /text|description|content|body|paragraph/i.test(name);

  return (
    <div className="props-field">
      {label}
      {long ? (
        <AutoTextarea
          value={str}
          placeholder={placeholderFor(field)}
          onChange={(e) => onChange({ type: 'string', value: e.target.value })}
        />
      ) : (
        <input
          value={str}
          placeholder={placeholderFor(field)}
          onChange={(e) => onChange({ type: 'string', value: e.target.value })}
        />
      )}
    </div>
  );
}

// Small fixed-position menu opened by clicking a set prop's label.
function ResetMenu({
  pos,
  onReset,
  onUnbind,
  unbindLabel,
  onClose,
}: {
  pos: LabelMenuPos;
  onReset: () => void;
  onUnbind?: (() => void) | null;
  unbindLabel: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onScroll = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey); // widget-local: Escape closes the reset menu.
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  return (
    <div ref={ref} className="prop-menu" style={{ left: pos.left, top: pos.top }}>
      {onUnbind && (
        <div className="prop-menu-item" onClick={onUnbind}>
          <CornerIcon size={12} />
          {unbindLabel}
        </div>
      )}
      <div className="prop-menu-item" onClick={onReset}>
        <ResetIcon size={12} />
        Reset to default property value
      </div>
    </div>
  );
}
