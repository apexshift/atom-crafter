// consumer: WpCollectionView only — its Fields tab.
// The Fields tab of a WordPress collection: a sidebar of mappings to include
// or exclude (plus "Add field"), and a detail table to retype them.
// State comes from useWpFieldMappings, owned by WpCollectionView.

import type { WpFieldMapping } from '../../platform/ipc';
import { WP_FIELD_TYPES, wpFieldTypeOf } from './wpEntryFields.ts';
import type { WpFieldMappings } from './useWpFieldMappings.ts';

function MappingToggleRow({ m, onToggle }: { m: WpFieldMapping; onToggle: (key: string) => void }) {
  return (
    <div className={`wp-field-row-sidebar${m.included ? '' : ' excluded'}`}>
      <button
        type="button"
        className={`cms-toggle${m.included ? ' on' : ''}`}
        aria-label={`Include ${m.label}`}
        aria-pressed={m.included}
        onClick={() => onToggle(m.key)}
      >
        <span className="cms-toggle-knob" />
      </button>
      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {m.label}
      </span>
    </div>
  );
}

export function WpFieldsSidebar({ fields }: { fields: WpFieldMappings }) {
  const coreMappings = fields.localMappings?.filter((m) => m.namespace === 'core') ?? [];
  const acfMappings = fields.localMappings?.filter((m) => m.namespace === 'acf') ?? [];
  const { showAddPicker, addPickerKey, addPickerType, availableFieldKeys } = fields;

  return (
    <>
      <div className="wp-fields-list">
        {/* Core mappings */}
        {coreMappings.map((m) => (
          <MappingToggleRow key={m.key} m={m} onToggle={fields.handleToggleInclude} />
        ))}

        {/* ACF section */}
        {acfMappings.length > 0 && (
          <>
            <div className="wp-fields-section-label">Advanced Custom Fields</div>
            {acfMappings.map((m) => (
              <MappingToggleRow key={m.key} m={m} onToggle={fields.handleToggleInclude} />
            ))}
          </>
        )}

        {/* Add field */}
        {!showAddPicker && (
          <button className="wp-add-field-btn" onClick={() => fields.setShowAddPicker(true)}>
            + Add field
          </button>
        )}

        {showAddPicker && (
          <div className="wp-add-field-picker">
            {availableFieldKeys.length > 0 ? (
              <select
                value={addPickerKey}
                onChange={(e) => fields.setAddPickerKey(e.target.value)}
                aria-label="Field key"
              >
                <option value="">— select field —</option>
                {availableFieldKeys.map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={addPickerKey}
                placeholder="Field key (e.g. custom_field)"
                style={{ fontSize: 12, height: 28, padding: '0 6px' }}
                onChange={(e) => fields.setAddPickerKey(e.target.value)}
              />
            )}
            <select
              value={addPickerType}
              onChange={(e) => {
                const type = wpFieldTypeOf(e.target.value);
                if (type) fields.setAddPickerType(type);
              }}
              aria-label="Field type"
            >
              {WP_FIELD_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <div className="wp-add-field-picker-actions">
              <button className="ghost" style={{ fontSize: 12 }} onClick={fields.cancelAddField}>Cancel</button>
              <button className="primary" style={{ fontSize: 12 }} onClick={fields.handleAddField} disabled={!addPickerKey.trim()}>Add</button>
            </div>
          </div>
        )}
      </div>

      <div className="wp-fields-footer">
        <button
          className="ghost"
          style={{ fontSize: 12 }}
          disabled={fields.inferring}
          onClick={fields.handleInfer}
        >
          {fields.inferring ? 'Inferring…' : '↺ Infer from live data'}
        </button>
        <button
          className="primary"
          style={{ fontSize: 12 }}
          disabled={!fields.dirty || fields.saving}
          onClick={fields.handleSave}
        >
          {fields.saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </>
  );
}

export function WpFieldsDetail({
  fields,
  onOpenDataSources,
}: {
  fields: WpFieldMappings;
  onOpenDataSources?: () => void;
}) {
  const { inferError, inferring, localMappings } = fields;
  return (
    <div className="cms-detail-body">
      {/* Error states */}
      {inferError === 'unreachable' && (
        <div className="props-empty">
          WordPress site unreachable.
          <div style={{ marginTop: 8 }}>
            <button className="primary" style={{ marginRight: 8 }} onClick={fields.handleInfer}>Retry</button>
            {onOpenDataSources && (
              <button className="ghost" onClick={onOpenDataSources}>Check connection in Data Sources</button>
            )}
          </div>
        </div>
      )}

      {inferError === 'no-entries' && !inferring && (
        <div className="props-empty">
          No published entries found. Publish some content in WordPress, then infer again.
        </div>
      )}

      {/* Empty state */}
      {!inferError && !localMappings && !inferring && (
        <div className="props-empty">
          No fields mapped yet. Click ↺ Infer from live data to get started.
        </div>
      )}

      {inferring && (
        <div className="props-empty">Inferring field types from live data…</div>
      )}

      {/* Fields table */}
      {!inferError && localMappings && !inferring && (
        <table className="wp-field-table">
          <thead>
            <tr>
              <th>Label</th>
              <th>WP key</th>
              <th>Type</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {localMappings.map((m) => (
              <tr key={m.key} className={m.included ? '' : 'excluded'}>
                <td>
                  {m.label}
                  <span className={`wp-namespace-badge${m.namespace === 'acf' ? ' acf' : ''}`}>
                    {m.namespace}
                  </span>
                </td>
                <td><span className="wp-wp-key">{m.key}</span></td>
                <td>
                  <select
                    className="wp-type-select"
                    value={m.type}
                    aria-label={`Type for ${m.label}`}
                    onChange={(e) => {
                      const type = wpFieldTypeOf(e.target.value);
                      if (type) fields.handleTypeChange(m.key, type);
                    }}
                  >
                    {WP_FIELD_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <span className={`wp-status-pill ${m.included ? 'included' : 'excluded'}`}>
                    {m.included ? 'Included' : 'Excluded'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
