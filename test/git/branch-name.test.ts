// @vitest-environment node
import { sanitizeBranchName as clean, branchNameError as why, isValidBranchName as ok } from '../../electron-renderer/features/git/branchName.js';

describe('branch-name — the name a new branch is given', () => {
  describe('what typing can produce', () => {
    test('a space becomes the separator it was meant as', () => expect(clean('my new branch')).toBe('my-new-branch'));
    test('a tab too', () => expect(clean('a\tb')).toBe('a-b'));
    test("git's own syntax characters are refused", () => expect(clean('a~b^c:d?e*f[g\\h')).toBe('abcdefgh'));
    test('control codes are refused', () => expect(clean('a\x07b\x7fc')).toBe('abc'));
    test('`..` is a range, not a name', () => expect(clean('a..b')).toBe('a.b'));
    test('`@{` is the reflog', () => expect(clean('main@{1}')).toBe('main1}'));
    test('an empty path component closes up', () => expect(clean('a//b')).toBe('a/b'));
    test("a name can't open with a dash", () => expect(clean('-x')).toBe('x'));
    test('nor with a dot or a slash', () => expect(clean('./x')).toBe('x'));
  });

  describe('what typing is left alone to do', () => {
    test("capitals are git's to accept, and it does", () => expect(clean('Feature/Login')).toBe('Feature/Login'));
    test('a slash is how branches are grouped', () => expect(clean('feat/login-form')).toBe('feat/login-form'));
    test('dots inside a name are fine', () => expect(clean('release/v1.2.x')).toBe('release/v1.2.x'));
    test('so are digits and underscores', () => expect(clean('fix_123')).toBe('fix_123'));
  });

  describe('the shape of the whole name', () => {
    test('nothing typed is not an error', () => { expect(why('')).toBeNull(); expect(why('   ')).toBeNull(); });
    test('a plain name is not an error', () => expect(why('feature/login')).toBeNull());
    test("`@` is git's own name for HEAD", () => expect(why('@')).toBeTruthy());
    test('a trailing slash has no name after it', () => expect(why('a/')).toBeTruthy());
    test('a trailing dot is refused by git', () => expect(why('a.')).toBeTruthy());
    test('`.lock` is reserved', () => expect(why('feature/login.lock')).toBeTruthy());
    test('in any component of the name', () => expect(why('a.lock/b')).toBeTruthy());
  });

  describe('names already taken', () => {
    const existing = ['main', 'feature/login'];
    test('an existing name says so', () => expect(/already exists/.test(why('main', existing) ?? '')).toBe(true));
    test('and one that differs only in case says why that counts', () =>
      expect(/same branch here/.test(why('Main', existing) ?? '')).toBe(true));
    test('a free name is free', () => expect(why('feature/logout', existing)).toBeNull());
  });

  describe('the answer the field acts on', () => {
    const existing = ['main', 'feature/login'];
    test('valid is the absence of a reason', () => {
      expect(ok('feature/logout', existing)).toBe(true);
      expect(ok('main', existing)).toBe(false);
    });
    test('and an empty field is never valid', () => {
      expect(ok('', existing)).toBe(false);
      expect(ok('   ', existing)).toBe(false);
    });
  });
});
