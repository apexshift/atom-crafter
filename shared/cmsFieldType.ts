// The CMS field types: what a collection field's value is inferred (or
// declared) to be. Shared because the main process names them too — the
// WordPress connector writes them to sources.json and turns them into zod
// schemas (electron/wp/) — and the IPC contracts carry them.
//
// Only the type crosses. Inference, defaults and transforms stay in
// src/schema/cmsSchema.ts, which re-exports this.
//
// No imports: loaded type-only by the main process and the renderer.

export type CmsFieldType =
  | 'code'
  | 'objects'
  | 'object'
  | 'list'
  | 'boolean'
  | 'number'
  | 'color'
  | 'email'
  | 'phone'
  | 'link'
  | 'image'
  | 'date'
  | 'longtext'
  | 'text'
  | 'empty';
