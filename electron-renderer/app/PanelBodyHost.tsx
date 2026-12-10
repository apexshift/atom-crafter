// consumer: maps rail order to registered bodies, wrapping each in Panel.View (#700)
import Panel from '../primitives/ui/Panel.tsx';
import { PanelViewRegistry } from '../primitives/ui/PanelViewRegistry.ts';
import {
  InspectorBodyRail,
  InspectorBodyRegistry,
  ManagerBodyRegistry,
  listRegisteredPanelBodies,
  type PanelBodyEntry,
  type PanelBodyRegistryClass,
  type RailViewSource,
} from './PanelBodyRegistry.ts';
import './loadManagerBodies.ts';
import './loadInspectorBodies.ts';

function PanelBodyHost({
  rail,
  bodies,
}: {
  rail: RailViewSource;
  bodies: PanelBodyRegistryClass;
}) {
  const entries: PanelBodyEntry[] = listRegisteredPanelBodies(rail, bodies);
  return (
    <>
      {entries.map((entry) => (
        <Panel.View
          key={entry.id}
          id={entry.id}
          {...(entry.title !== undefined ? { title: entry.title } : {})}
          {...(entry.dataTour !== undefined ? { 'data-tour': entry.dataTour } : {})}
        >
          {entry.render()}
        </Panel.View>
      ))}
    </>
  );
}

export function ManagerViewHost() {
  return <PanelBodyHost rail={PanelViewRegistry} bodies={ManagerBodyRegistry} />;
}

export function InspectorViewHost() {
  return <PanelBodyHost rail={InspectorBodyRail} bodies={InspectorBodyRegistry} />;
}
