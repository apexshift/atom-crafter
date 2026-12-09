// consumer: Component Props list legend for the curated type catalogue (#399)
// Legend of the curated prop type catalogue, shown under the Component Props
// list so authors can read the list-row glyphs against the picker vocabulary.

import React from 'react';
import { PROPERTY_TYPE_CATALOGUE } from '../../property-editor/propertyTypeCatalogue.ts';

export default function PropertyTypeLegend() {
  return (
    <section className="prop-legend" aria-labelledby="prop-legend-title">
      <header className="prop-legend-head">
        <h3 id="prop-legend-title" className="prop-legend-title">
          Type legend
        </h3>
      </header>
      <ul className="prop-legend-body">
        {PROPERTY_TYPE_CATALOGUE.map((entry) => (
          <li key={entry.value} className="prop-legend-row">
            <span className="prop-legend-icon" aria-hidden="true">
              {entry.icon}
            </span>
            <span className="prop-legend-label">{entry.label}</span>
            <span className="prop-legend-desc">{entry.description}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
