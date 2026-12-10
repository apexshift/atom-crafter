// consumer: Inspector body for the Settings view
import { InspectorBodyRegistry } from '../../app/PanelBodyRegistry.ts';
import { InstancePropsBody } from '../../features/props/InstancePropsBody.tsx';

function SettingsBody() {
  // Always `settings`: this tab *is* Settings, so fields render open — no
  // nested accordion. (`all` kept the fold for a combined props+settings view.)
  return <InstancePropsBody mode="settings" />;
}

InspectorBodyRegistry.register({
  id: 'settings',
  render: () => <SettingsBody />,
});
