// PROTOTYPE (throwaway) — shared state for Stacki-parity props gate (#385).
// Question: does the drill-in gate feel right in Atom Crafter chrome?

import { useCallback, useState } from 'react';

/** Scenarios the user walks to feel the gate. */
export const SCENARIOS = [
  {
    id: 'page-instance',
    label: '1 · Page + Button',
    blurb: 'On a page with <Button> selected. Schema authoring must be unavailable.',
    openKind: 'page',
    openLabel: 'index.astro',
    selection: { kind: 'instance', name: 'Button', tag: '<Button title="Go" />' },
    stack: ['index.astro'],
  },
  {
    id: 'drilled-button',
    label: '2 · Drill into Button',
    blurb: 'Open Button.astro. Prop schema may appear for Button only.',
    openKind: 'component',
    openLabel: 'Button.astro',
    selection: { kind: 'root', name: 'Button', tag: 'Button.astro' },
    stack: ['index.astro', 'Button.astro'],
  },
  {
    id: 'nested-select',
    label: '3 · Nested Icon in Button',
    blurb: 'Still in Button.astro; select <Icon>. Schema stays Button; Settings = Icon instance props.',
    openKind: 'component',
    openLabel: 'Button.astro',
    selection: { kind: 'instance', name: 'Icon', tag: '<Icon name="arrow" />' },
    stack: ['index.astro', 'Button.astro'],
  },
  {
    id: 'drilled-icon',
    label: '4 · Drill into Icon',
    blurb: 'Open Icon.astro. Prop schema switches to Icon.',
    openKind: 'component',
    openLabel: 'Icon.astro',
    selection: { kind: 'root', name: 'Icon', tag: 'Icon.astro' },
    stack: ['index.astro', 'Button.astro', 'Icon.astro'],
  },
];

const SCHEMAS = {
  Button: [
    { id: 'b1', name: 'title', type: 'string', required: true, defaultVal: '""' },
    { id: 'b2', name: 'variant', type: "'primary' | 'ghost'", required: false, defaultVal: "'primary'" },
    { id: 'b3', name: 'disabled', type: 'boolean', required: false, defaultVal: 'false' },
  ],
  Icon: [
    { id: 'i1', name: 'name', type: 'string', required: true, defaultVal: '""' },
    { id: 'i2', name: 'size', type: 'number', required: false, defaultVal: '16' },
  ],
};

const INSTANCE = {
  Button: { title: 'Go', variant: 'primary', disabled: false },
  Icon: { name: 'arrow', size: 16 },
};

export function schemaFor(openLabel) {
  if (openLabel === 'Button.astro') return { owner: 'Button', props: SCHEMAS.Button };
  if (openLabel === 'Icon.astro') return { owner: 'Icon', props: SCHEMAS.Icon };
  return null;
}

export function instanceFor(selection) {
  if (!selection || selection.kind !== 'instance') return null;
  const values = INSTANCE[selection.name];
  if (!values) return null;
  const props = SCHEMAS[selection.name] || [];
  return { owner: selection.name, props, values: { ...values } };
}

/** Whether Stacki-style Properties rail tab is unlocked. */
export function schemaGateOpen(scenario) {
  return scenario.openKind === 'component';
}

export function useGateModel() {
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id);
  const scenario = SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0];

  const setScenario = useCallback((id) => setScenarioId(id), []);
  const step = useCallback((delta) => {
    setScenarioId((cur) => {
      const i = SCENARIOS.findIndex((s) => s.id === cur);
      const next = (i + delta + SCENARIOS.length) % SCENARIOS.length;
      return SCENARIOS[next].id;
    });
  }, []);

  const schema = schemaFor(scenario.openLabel);
  const instance = instanceFor(scenario.selection);
  const gateOpen = schemaGateOpen(scenario);

  return {
    scenario,
    scenarios: SCENARIOS,
    setScenario,
    step,
    schema,
    instance,
    gateOpen,
    /** Full relevant state — surface after every action. */
    snapshot: {
      scenario: scenario.id,
      openKind: scenario.openKind,
      openLabel: scenario.openLabel,
      selection: scenario.selection,
      stack: scenario.stack,
      schemaGateOpen: gateOpen,
      schemaOwner: schema?.owner ?? null,
      instanceOwner: instance?.owner ?? null,
    },
  };
}
