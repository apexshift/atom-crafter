import React from 'react';
import { ConfirmHost } from '../ui/ConfirmDialog.tsx';
import ExampleBoundary from './ExampleBoundary.tsx';
import type { CatalogueEntry } from './types.ts';

export default function Catalogue({ entries }: { entries: CatalogueEntry[] }): React.JSX.Element {
  return (
    <main className="catalogue">
      <h1>Widget catalogue</h1>
      {entries.map((entry) => (
        <section key={entry.name} className="catalogue-entry">
          <h2>{entry.name}</h2>
          <p>{entry.description}</p>
          {entry.examples.map((example) => (
            <figure key={example.label} className="catalogue-example">
              <figcaption>{example.label}</figcaption>
              {example.needsRealApp !== undefined ? (
                <p className="catalogue-needs-app">Needs the real app: {example.needsRealApp}</p>
              ) : (
                <ExampleBoundary>{example.render()}</ExampleBoundary>
              )}
            </figure>
          ))}
        </section>
      ))}
      <ConfirmHost />
    </main>
  );
}
