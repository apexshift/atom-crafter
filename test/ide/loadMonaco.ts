export async function loadMonaco(): Promise<typeof import('monaco-editor')> {
  const monaco = await import('monaco-editor');
  await Promise.all([
    // @ts-expect-error Monaco ships this mode module without types.
    import('monaco-editor/esm/vs/language/typescript/tsMode.js'),
    // @ts-expect-error Monaco ships this mode module without types.
    import('monaco-editor/esm/vs/language/css/cssMode.js'),
    // @ts-expect-error Monaco ships this mode module without types.
    import('monaco-editor/esm/vs/language/html/htmlMode.js'),
    // @ts-expect-error Monaco ships this mode module without types.
    import('monaco-editor/esm/vs/language/json/jsonMode.js'),
  ]);
  return monaco;
}
