// consumer: Manager rail panel — lists Astro integrations configured in astro.config.mjs
import React, { useEffect, useState } from 'react';
import { usePanelViewHead } from '../ui/Panel.tsx';
import { ipc } from '../ipc/ipc';
import { IntegrationsIcon } from '../icons/index.ts';

interface IntegrationsPanelProps {
  project: { path: string };
}

interface IntegrationsData {
  integrations: string[];
  devServerRequired: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `integrationsData` is untyped on the bridge; decode what the panel shows. */
function decodeIntegrations(value: unknown): IntegrationsData | null {
  if (!isRecord(value)) return null;
  const { integrations, devServerRequired } = value;
  if (!Array.isArray(integrations)) return null;
  return {
    integrations: integrations.filter((i): i is string => typeof i === 'string'),
    devServerRequired: devServerRequired === true,
  };
}

export default function IntegrationsPanel({ project }: IntegrationsPanelProps) {
  const [data, setData] = useState<IntegrationsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setData(null);
    (async () => {
      const result = await ipc.project.integrations();
      if (!live) return;
      setLoading(false);
      if (result.ok) setData(decodeIntegrations(result.value));
    })();
    return () => {
      live = false;
    };
  }, [project.path]);

  usePanelViewHead(<h2>Integrations</h2>);

  if (loading) {
    return <div className="panel__body__view props-empty">Loading…</div>;
  }

  if (!data) {
    return (
      <div className="panel__body__view props-empty">
        Could not read integration data.
      </div>
    );
  }

  if (data.devServerRequired) {
    return (
      <div
        className="panel__body__view props-empty"
        role="status"
        aria-live="polite"
      >
        Start the dev server to detect integrations.
      </div>
    );
  }

  if (data.integrations.length === 0) {
    return (
      <div className="panel__body__view props-empty">
        No integrations configured in astro.config.mjs.
      </div>
    );
  }

  return (
    <div className="panel__body__view">
      <ul className="integrations-list" role="list" aria-label="Installed Astro integrations">
        {data.integrations.map((name) => (
          <li key={name} className="list-item integrations-row" role="listitem">
            <span className="icon" aria-hidden="true">
              <IntegrationsIcon size={13} />
            </span>
            <span className="label">{name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
