export async function loadMonaco(): Promise<typeof import('monaco-editor')> {
  const monaco = await import('monaco-editor');
  await Promise.all([
    // @ts-expect-error Monaco ships this worker module without types.
    import('monaco-editor/esm/vs/language/typescript/workerManager.js'),
    // @ts-expect-error Monaco ships this worker module without types.
    import('monaco-editor/esm/vs/language/css/workerManager.js'),
    // @ts-expect-error Monaco ships this worker module without types.
    import('monaco-editor/esm/vs/language/html/workerManager.js'),
    // @ts-expect-error Monaco ships this worker module without types.
    import('monaco-editor/esm/vs/language/json/workerManager.js'),
  ]);
  return monaco;
}
