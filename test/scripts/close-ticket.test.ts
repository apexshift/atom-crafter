// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { closeVerdict } from '../../scripts/close-ticket.mjs';

const merged = { state: 'MERGED', baseRefName: 'main', mergeCommit: { oid: 'c85883ca0000' } };

describe('close-ticket', () => {
  it('closes when the pull request merged into main and its merge commit is on origin/main', () => {
    expect(closeVerdict(merged, true)).toEqual({ ok: true, sha: 'c85883ca0000' });
  });

  it('keeps the ticket open while the pull request is still open', () => {
    const verdict = closeVerdict({ state: 'OPEN', baseRefName: 'main', mergeCommit: null }, false);

    expect(verdict).toEqual({ ok: false, reason: 'pull request is open, not merged' });
  });

  it('keeps the ticket open when the pull request merged into a feature branch', () => {
    const verdict = closeVerdict({ ...merged, baseRefName: 'feature/effects-into-framework' }, false);

    expect(verdict).toEqual({ ok: false, reason: 'pull request merged into feature/effects-into-framework, not main' });
  });

  it('keeps the ticket open when the merge commit is not on origin/main', () => {
    expect(closeVerdict(merged, false)).toEqual({ ok: false, reason: 'merge commit c85883ca0000 is not on origin/main' });
  });
});
