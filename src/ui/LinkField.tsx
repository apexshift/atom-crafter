// consumer: composes Select and AssetField into an href editor; needs project context.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Select from './Select.jsx';
import AssetField from './AssetField.jsx';
import { ElementLinkIcon, FileIcon, PhoneIcon, ImgIcon } from '../icons/index.ts';
import type { PropValue } from '../panels/propBindings.tsx';

// Webflow-style link settings for href props: a Type segmented control
// (URL / Page / Section / Email / Phone / Asset) whose fields all compile
// down to one href string. Plain URL mode stays available for anything
// custom; the value's shape picks the initial type.
//
// context: { pages: [{name, route}], sectionIds: [string], projectPath }

const TYPES = [
  { id: 'url', title: 'URL', icon: <ElementLinkIcon size={13} /> },
  { id: 'page', title: 'Page', icon: <FileIcon size={13} /> },
  { id: 'section', title: 'Page section', icon: <b style={{ fontSize: 12 }}>#</b> },
  { id: 'email', title: 'Email', icon: <b style={{ fontSize: 12 }}>@</b> },
  { id: 'phone', title: 'Phone', icon: <PhoneIcon size={13} /> },
  { id: 'asset', title: 'File / asset', icon: <ImgIcon size={13} /> },
] as const;

type LinkTypeId = (typeof TYPES)[number]['id'];

export interface LinkFieldContext {
  pages?: { name: string; route: string }[];
  sectionIds?: string[];
  projectPath?: string;
}

export interface LinkFieldProps {
  value?: PropValue;
  context: LinkFieldContext;
  onChange: (value: { type: 'string'; value: string }, immediate?: boolean) => void;
}

function detectType(str: string, pages: LinkFieldContext['pages']): LinkTypeId {
  if (!str) return 'url';
  if (str.startsWith('#')) return 'section';
  if (str.startsWith('mailto:')) return 'email';
  if (str.startsWith('tel:')) return 'phone';
  if ((pages || []).some((p) => p.route === str)) return 'page';
  if (str.startsWith('/') && /\.[a-z0-9]+$/i.test(str)) return 'asset';
  return 'url';
}

function parseMailto(str: string): { email: string; subject: string } {
  const m = String(str).match(/^mailto:([^?]*)(?:\?(.*))?$/);
  if (!m) return { email: '', subject: '' };
  let subject = '';
  try {
    subject = new URLSearchParams(m[2] || '').get('subject') || '';
  } catch {
    /* malformed query — leave subject empty */
  }
  return { email: m[1] || '', subject };
}

export default function LinkField({ value, context, onChange }: LinkFieldProps): React.JSX.Element {
  const str = value && value.type === 'string' ? value.value : '';
  const [type, setType] = useState<LinkTypeId>(() => detectType(str, context.pages));
  const lastRef = useRef(str);
  const previewOriginRef = useRef<string | null>(null);

  // External changes (undo, switching nodes without remount) re-detect.
  useEffect(() => {
    if (str !== lastRef.current) {
      setType(detectType(str, context.pages));
      lastRef.current = str;
    }
  }, [str]);

  const commit = (next: string, immediate = false) => {
    lastRef.current = next;
    onChange({ type: 'string', value: next }, immediate);
  };

  // Sliding highlight behind the active type button. Measuring once on mount
  // isn't enough: the Settings pane is display:none while the Style tab is up,
  // so a field that mounts behind it measures a zero-wide chip — invisible,
  // and it would stay that way until the type was changed. Re-measure after
  // every render (the panel re-renders when the tab comes back) and whenever
  // the row itself resizes (panel drag, or gaining a box on reveal).
  const rowRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Partial<Record<LinkTypeId, HTMLButtonElement | null>>>({});
  const typeRef = useRef(type);
  typeRef.current = type;
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  const measure = () => {
    const el = btnRefs.current[typeRef.current];
    const next = el && el.offsetWidth ? { left: el.offsetLeft, width: el.offsetWidth } : null;
    // Same numbers must yield the same object, or measuring on every render
    // would re-render forever.
    setIndicator((prev) =>
      prev && next && prev.left === next.left && prev.width === next.width ? prev : next
    );
  };
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    if (!rowRef.current || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(rowRef.current);
    return () => ro.disconnect();
  }, []);

  const { email, subject } = type === 'email' ? parseMailto(str) : { email: '', subject: '' };

  return (
    <>
      <div className="link-types" ref={rowRef}>
        {indicator && <span className="link-types-indicator" style={indicator} />}
        {TYPES.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              btnRefs.current[t.id] = el;
            }}
            type="button"
            className={type === t.id ? 'on' : ''}
            title={t.title}
            onClick={() => setType(t.id)}
          >
            {t.icon}
          </button>
        ))}
      </div>

      {type === 'url' && (
        <input
          value={str}
          placeholder="#"
          spellCheck={false}
          onChange={(e) => commit(e.target.value)}
        />
      )}

      {type === 'page' && (
        <Select
          value={(context.pages || []).some((p) => p.route === str) ? str : ''}
          placeholder="Choose a page…"
          options={(context.pages || []).map((p) => ({
            value: p.route,
            label: `${p.name.replace(/\.(astro|md)$/i, '')}  ·  ${p.route}`,
          }))}
          onChange={(v) => { previewOriginRef.current = null; commit(v, true); }}
          onPreview={(v) => {
            if (v === null) {
              const orig = previewOriginRef.current;
              previewOriginRef.current = null;
              if (orig !== null) commit(orig, true);
            } else {
              if (previewOriginRef.current === null) previewOriginRef.current = str;
              commit(v, true);
            }
          }}
        />
      )}

      {type === 'section' &&
        ((context.sectionIds || []).length > 0 ? (
          <Select
            value={
              str.startsWith('#') && (context.sectionIds || []).includes(str.slice(1)) ? str : ''
            }
            placeholder="Choose a section…"
            options={(context.sectionIds || []).map((id) => ({ value: `#${id}`, label: `#${id}` }))}
            onChange={(v) => { previewOriginRef.current = null; commit(v, true); }}
            onPreview={(v) => {
              if (v === null) {
                const orig = previewOriginRef.current;
                previewOriginRef.current = null;
                if (orig !== null) commit(orig, true);
              } else {
                if (previewOriginRef.current === null) previewOriginRef.current = str;
                commit(v, true);
              }
            }}
          />
        ) : (
          <div className="link-note">
            No elements on this page have an <code>id</code> yet — set one in an element's
            attributes to anchor-link to it.
          </div>
        ))}

      {type === 'email' && (
        <>
          <input
            value={email}
            placeholder="e.g. bob@gmail.com"
            spellCheck={false}
            onChange={(e) =>
              commit(
                `mailto:${e.target.value.trim()}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`
              )
            }
          />
          <input
            value={subject}
            placeholder="Subject (optional)"
            onChange={(e) =>
              commit(
                `mailto:${email}${e.target.value ? `?subject=${encodeURIComponent(e.target.value)}` : ''}`
              )
            }
          />
        </>
      )}

      {type === 'phone' && (
        <input
          value={str.startsWith('tel:') ? str.slice(4) : ''}
          placeholder="e.g. +14155551212"
          spellCheck={false}
          onChange={(e) => commit(`tel:${e.target.value.replace(/\s+/g, '')}`)}
        />
      )}

      {type === 'asset' && (
        <AssetField
          value={detectType(str, context.pages) === 'asset' ? str : ''}
          mediaKind="asset"
          projectPath={context.projectPath}
          showModeToggle={false}
          onChange={(v, immediate) => commit(v || '', immediate)}
        />
      )}
    </>
  );
}
