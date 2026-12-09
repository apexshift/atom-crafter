import { describe, expect, test } from 'vitest';
import {
  RELEASES_LATEST_URL,
  UNSIGNED_MAC_UPDATE_DETAIL,
  UNSIGNED_MAC_UPDATE_MESSAGE,
  isMacCodeSignatureError,
  macAppBundlePathFromExecPath,
  verifyMacAppCodeSignature,
} from '../../electron-main/app/autoUpdateSupport.ts';

describe('autoUpdateSupport', () => {
  test('recognises the Squirrel macOS code-signature error', () => {
    expect(
      isMacCodeSignatureError(
        new Error('Could not get code signature for running application'),
      ),
    ).toBe(true);
    expect(isMacCodeSignatureError(new Error('HttpError: 404'))).toBe(false);
  });

  test('resolves the .app bundle from Contents/MacOS/exec', () => {
    expect(
      macAppBundlePathFromExecPath(
        '/Applications/AtomCrafter.app/Contents/MacOS/AtomCrafter',
      ),
    ).toBe('/Applications/AtomCrafter.app');
  });

  test('treats non-Darwin platforms as signed for updater purposes', async () => {
    await expect(
      verifyMacAppCodeSignature('/any/path', 'linux'),
    ).resolves.toBe(true);
  });

  test('points unsigned users at the public releases page', () => {
    expect(RELEASES_LATEST_URL).toContain('atom-crafter-releases/releases/latest');
    expect(UNSIGNED_MAC_UPDATE_MESSAGE.toLowerCase()).toContain('signed');
    expect(UNSIGNED_MAC_UPDATE_DETAIL).toContain('dist:mac:unsigned');
  });
});
