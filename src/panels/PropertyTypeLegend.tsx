// consumer: Component Props list legend for the curated type catalogue (#399)
// Legend of the curated prop type catalogue, shown under the Component Props
// list so authors can read the list-row glyphs against the picker vocabulary.

import React from 'react';
import { PROPERTY_TYPE_CATALOGUE } from '../propertyTypeCatalogue.ts';

export default function PropertyTypeLegend() {
  return (
    <ul className="cpp_type-legend" aria-label="Prop type catalogue">
      {PROPERTY_TYPE_CATALOGUE.map((entry) => (
        <li key={entry.value} className="cpp_type-legend-row">
          <span className="cpp_type-legend-icon" aria-hidden="true">
            {entry.icon}
          </span>
          <span className="cpp_type-legend-label">{entry.label}</span>
          <span className="cpp_type-legend-desc">{entry.description}</span>
        </li>
      ))}
    </ul>
  );
}
