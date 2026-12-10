# Props

This directory owns the Settings inspector, the prop schema editor, and the model those panels read.

`settings.tsx` registers the Settings body and renders `InstancePropsBody`. `props.tsx` registers the Props body. `prop-schema.tsx` registers the schema body. `component-model/` holds prop values, names, and the properties bridge. `property-editor/` holds the type catalogue. `useInstanceProps.ts` reads the props of the instance a component was opened from.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives, stores, and other features do not import this directory. `electron-renderer/app` loads `settings.tsx` and `props.tsx`. The structure panel takes `isDataBound` from `electron-renderer/app/structureDataBound.ts`. `ListField` reads list text from `shared/arrayValue.ts`. `RichContent` reads a bind path from `shared/bindPick.ts`. `engine/component-model/slotAttr.ts` decides whether a moved node keeps its `slot` attribute.
