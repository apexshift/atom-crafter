// Helpers for the File → Check for Updates path and the scheduled auto-update
// check. Kept out of main.ts so the unsigned-Mac messaging can be unit-tested
// without booting Electron.
import path from 'node:path';
import { execFile } from 'node:child_process';

/** Public feed / installer landing for AtomCrafter releases. */
export const RELEASES_LATEST_URL =
  'https://github.com/apexshift/atom-crafter-releases/releases/latest';

/**
 * Squirrel.Mac (Electron's native macOS updater) refuses to run unless the
 * installed .app has a Developer ID code signature. Unsigned builds —
 * `pnpm dist:mac:unsigned`, or CI without `MAC_CSC_*` secrets — hit:
 * "Could not get code signature for running application".
 */
export function isMacCodeSignatureError(error: unknown): boolean {
  const message = (
    error instanceof Error ? error.message : String(error ?? '')
  ).toLowerCase();
  return (
    message.includes('could not get code signature') ||
    message.includes('code signature for running application')
  );
}

/** Walk from Contents/MacOS/<bin> up to the .app bundle root. */
export function macAppBundlePathFromExecPath(execPath: string): string {
  // …/AtomCrafter.app/Contents/MacOS/AtomCrafter → …/AtomCrafter.app
  return path.dirname(path.dirname(path.dirname(execPath)));
}

/**
 * True when `codesign --verify` accepts the bundle (or we are not on Darwin).
 * A missing/invalid signature means Squirrel auto-update cannot run.
 */
export function verifyMacAppCodeSignature(
  execPath: string,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
  if (platform !== 'darwin') return Promise.resolve(true);

  const bundlePath = macAppBundlePathFromExecPath(execPath);
  return new Promise((resolve) => {
    // No --quiet: some macOS codesign builds reject it. Success is exit 0
    // with empty stderr; unsigned bundles exit non-zero.
    execFile('codesign', ['--verify', bundlePath], (error) => {
      resolve(error == null);
    });
  });
}

export const UNSIGNED_MAC_UPDATE_MESSAGE =
  'This Mac build isn’t signed for automatic updates.';

export const UNSIGNED_MAC_UPDATE_DETAIL =
  'Auto-update on macOS needs a Developer ID–signed AtomCrafter. Unsigned builds (`pnpm dist:mac:unsigned`, or a CI release without Mac signing secrets) cannot use Check for Updates.\n\nYou can download the latest installer from GitHub instead.';
