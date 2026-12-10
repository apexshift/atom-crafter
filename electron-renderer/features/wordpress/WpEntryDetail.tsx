// consumer: WpCollectionView only — its Browse detail body.
// Read-only detail body for one WordPress entry: core scalar fields, then a
// labelled section per plugin namespace (ACF, Yoast, …).

import { useMemo } from 'react';
import { HideIcon } from '../../primitives/icons/index.ts';
import { labelize } from '../../../shared/cmsLabel.ts';
import {
  asDisplayString,
  coreFieldKeys,
  pluginSectionsOf,
  stripHtml,
  type WpEntry,
} from './wpEntryFields.ts';

function FieldRow({ label, value, htmlFields }: { label: string; value: unknown; htmlFields?: boolean }) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'object' || Array.isArray(value)) return null;

  let display = asDisplayString(value);
  if (htmlFields || label === 'content' || label === 'excerpt') {
    display = stripHtml(display);
  }
  if (!display) return null;

  return (
    <div className="cms-field text">
      <div className="cms-field-head">
        <label>{labelize(label)}</label>
      </div>
      <div className="content-read">{display}</div>
    </div>
  );
}

/** Renders a flat plugin namespace (acf, yoast_head_json, etc.) as a labelled section. */
function PluginSection({ label, data }: { label: string; data: unknown }) {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const fields = Object.entries(data).filter(([, v]) =>
    v !== null && v !== undefined && v !== '' && typeof v !== 'object' && !Array.isArray(v)
  );
  if (!fields.length) return null;

  return (
    <>
      <div className="cms-field-group-label" style={{ padding: '8px 12px 2px', fontSize: '11px', opacity: 0.5, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {label}
      </div>
      {fields.map(([key, value]) => (
        <FieldRow key={key} label={key} value={value} />
      ))}
    </>
  );
}

export default function WpEntryDetail({ entry }: { entry: WpEntry }) {
  const coreFields = useMemo(() => coreFieldKeys(entry), [entry]);
  const pluginSections = useMemo(() => pluginSectionsOf(entry), [entry]);
  return (
    <>
      <div className="content-banner">
        <HideIcon size={12} />
        <span>WordPress — read-only</span>
      </div>

      {coreFields.map((key) => (
        <FieldRow key={key} label={key} value={entry[key]} />
      ))}

      {pluginSections.map((section) => (
        <PluginSection key={section.key} label={section.label} data={entry[section.key]} />
      ))}
    </>
  );
}
