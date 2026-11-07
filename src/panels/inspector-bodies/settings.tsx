// consumer: Inspector body for the Settings view
import { InspectorBodyRegistry } from '../PanelBodyRegistry.ts';
import { useEditorPanel } from '../editorPanelContext.tsx';
import { InstancePropsBody } from './InstancePropsBody.tsx';

function SettingsBody() {
  const { selectsComponentOrLayout } = useEditorPanel();
  return <InstancePropsBody mode={selectsComponentOrLayout ? 'settings' : 'all'} />;
}

InspectorBodyRegistry.register({
  id: 'settings',
  render: () => <SettingsBody />,
});
