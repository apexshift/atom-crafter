import { useHostReader } from './styleStoreReader'

export function ClasslessComponentNotice({ componentName }: { componentName: string }) {
  const reader = useHostReader()
  const open = () => {
    const { selectedId, openComponent } = reader.getState()
    if (selectedId) openComponent?.(componentName, selectedId)
  }
  return (
    <div className="embed-editor_component-notice" role="note">
      <p>{componentName} does not accept class, so this instance has no element class to style. Open the component to style its root.</p>
      <button type="button" className="embed-editor_component-open" onClick={open}>Open component</button>
    </div>
  )
}
