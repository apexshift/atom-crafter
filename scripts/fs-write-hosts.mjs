export const BANNED_FS_CALLS = [
  'writeFile',
  'writeFileSync',
  'rename',
  'renameSync',
  'unlink',
  'unlinkSync',
  'rm',
  'rmSync',
];

export const FS_WRITE_ALLOW_PREFIX = 'electron-main/documents/';

export function fsWriteBanMessage() {
  return `Direct fs writes are only allowed in ${FS_WRITE_ALLOW_PREFIX}. Use projectFs.write from ${FS_WRITE_ALLOW_PREFIX}projectFs.ts.`;
}
