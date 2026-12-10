# Component model

This directory owns the values a component instance and its schema share.

The files are `bindings.ts`, `componentName.ts`, `componentPropertiesBridge.ts`, `extractProps.ts`, `instanceProps.ts`, `propertyOptions.ts`, and `templateCodec.ts`. `bindings.ts` reads expression props and turns a field into the text written in the file. `componentName.ts` checks a component name. `extractProps.ts` lists what a selection reads from the page around it. `instanceProps.ts` resolves the props of the instance a component was opened from. `propertyOptions.ts` reads a literal union. `componentPropertiesBridge.ts` and `templateCodec.ts` call the main process.

A file here does not import another feature, `electron`, or `electron-main`.

Primitives, stores, and other features do not import this directory. `shared/arrayValue.ts` and `shared/bindPick.ts` stay outside it because a primitive reads them. `electron-renderer/component-model/slotAttr.ts` stays there because the page model imports it.
