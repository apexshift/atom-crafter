export async function loadMonaco(): Promise<typeof import('monaco-editor')> {
  const monaco = await import('monaco-editor');
  // @ts-expect-error Monaco ships this worker module without types.
  await import('monaco-editor/esm/vs/language/typescript/workerManager.js');
  return monaco;
}
