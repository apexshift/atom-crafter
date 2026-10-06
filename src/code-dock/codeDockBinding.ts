export function isEditableInDock(format?: string): boolean {
  return format !== 'md' && format !== 'mdx';
}
