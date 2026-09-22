// Ambient types for scripts/ imports used by the main process.
// scripts/ stays outside this migration's TypeScript program (#288 / #305).

declare module '../scripts/fix-node-pty-permissions' {
  export function fixNodePtyPermissions(nodePtyDir: string): string[];
}
