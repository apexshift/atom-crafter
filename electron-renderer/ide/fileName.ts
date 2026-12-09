// consumer: IDE tab strip / dirty-close dialog basename (#592).

/** Final path segment for display chrome. */
export function fileName(path: string): string {
  return path.split(/[/\\]/).pop() || path;
}
