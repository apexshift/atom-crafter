import React, { useEffect, useState } from 'react';
import type { ConformanceResult, PropInfo, UsageData } from './devIntelligence.ts';

type Props = {
  entryName: string;
  usage: UsageData | null;
  conformance: ConformanceResult | null;
  propsData: Record<string, PropInfo>;
};

function StatBadge({
  label,
  value,
  variant,
}: {
  label: string;
  value: React.ReactNode;
  variant?: 'pass' | 'fail';
}): React.JSX.Element {
  const cls = variant ? ` catalogue-intel-badge--${variant}` : '';
  return (
    <span className={`catalogue-intel-stat${cls}`}>
      <span className="catalogue-intel-stat-label">{label}</span>
      <span className="catalogue-intel-stat-value">{value}</span>
    </span>
  );
}

export default function DevIntelligencePanel({
  entryName,
  usage,
  conformance,
  propsData,
}: Props): React.JSX.Element {
  const [expanded, setExpanded] = useState(false);
  // Reset on entry change
  useEffect(() => setExpanded(false), [entryName]);

  const propsCount = Object.keys(propsData).length;
  const conformanceVariant = conformance == null ? undefined : conformance.pass ? 'pass' : 'fail';
  const conformanceLabel = conformance == null ? '—' : conformance.pass ? 'Pass' : 'Fail';

  return (
    <div className="catalogue-intel">
      <button
        type="button"
        className="catalogue-intel-bar"
        aria-expanded={expanded}
        onClick={() => setExpanded((e) => !e)}
      >
        <StatBadge label="Usage" value={usage?.count ?? 0} />
        <StatBadge label="Conformance" value={conformanceLabel} variant={conformanceVariant} />
        <StatBadge label="Props" value={propsCount} />
        <span className="catalogue-intel-chevron">{expanded ? '▾' : '▸'}</span>
      </button>

      {expanded && (
        <div className="catalogue-intel-panel">
          <section className="catalogue-intel-section">
            <h3>Usage</h3>
            {usage ? (
              <>
                <p className="catalogue-intel-section-count">{usage.count} importing file{usage.count === 1 ? '' : 's'}</p>
                <ul className="catalogue-intel-importers">
                  {usage.importers.map((imp) => (
                    <li key={imp}><code>{imp}</code></li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="catalogue-intel-empty">No usage data found.</p>
            )}
          </section>

          <section className="catalogue-intel-section">
            <h3>Token conformance</h3>
            {conformance == null ? (
              <p className="catalogue-intel-empty">No conformance data available.</p>
            ) : conformance.pass ? (
              <p className="catalogue-intel-pass">All token rules pass.</p>
            ) : (
              <ul className="catalogue-intel-problems">
                {conformance.problems.map((p) => (
                  <li key={`${p.filename}:${p.line}`}>
                    <code>{p.filename}:{p.line}</code> — {p.message}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="catalogue-intel-section">
            <h3>Props</h3>
            {propsCount === 0 ? (
              <p className="catalogue-intel-empty">No props data available.</p>
            ) : (
              <table className="catalogue-intel-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Type</th>
                    <th>Default</th>
                    <th>Required</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(propsData).map(([name, info]) => (
                    <tr key={name}>
                      <td><code>{name}</code></td>
                      <td><code>{info.type.name}</code></td>
                      <td>{info.defaultValue?.value ?? '—'}</td>
                      <td>{info.required ? 'Yes' : 'No'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
