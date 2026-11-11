# Release housekeeping

Quick reference for diagnosing and recovering from failed or partial releases.

---

## Before `pnpm release`

1. Fill `CHANGELOG.md` `[Unreleased]` with what this version ships.
2. Update `docs/roadmap.md` for anything that Unreleased closes: flip baseline-table cells / phase sections to ✅, bump the header **Updated** date and Atom Crafter version, adjust area scores if caps changed. Leave competitor columns alone unless you re-audited them.
3. Working tree otherwise clean; on `main` and up to date with `origin/main` (the release script enforces this).

Do roadmap **before** the release tag so the tagged tree matches the parity doc. A follow-up commit after the tag is recovery, not the normal path.

---

## Architecture summary

| Repo | Role |
|---|---|
| `apexshift/atom-crafter` | Source, tags, CI workflows |
| `apexshift/atom-crafter-releases` | Published releases and auto-updater assets (**must stay public**) |

`electron-updater` reads the GitHub Atom feed and `latest(-mac).yml` **without a token**. If `atom-crafter-releases` is private, GitHub answers those unauthenticated requests with **404**, and **Check for Updates…** shows `HttpError: 404`. Source stays in the private `atom-crafter` repo; only the installers and channel files are public.

Confirm the feed is reachable (no auth):

```bash
curl -sI -o /dev/null -w "%{http_code}\n" \
  -H 'Accept: application/xml' \
  https://github.com/apexshift/atom-crafter-releases/releases.atom
curl -sL -o /dev/null -w "%{http_code}\n" \
  https://github.com/apexshift/atom-crafter-releases/releases/latest/download/latest-mac.yml
```

Both should print `200` (or `302` then a following `-L` fetch of `200`).

### macOS code signing

Squirrel.Mac (used by `electron-updater` on macOS) requires a Developer ID
signature on the installed `.app`. If CI logs `No signing secrets — building
unsigned`, **Check for Updates…** will not run the native updater; the app
shows a clear dialog and links to the latest GitHub release instead.

Confirm an installed build:

```bash
codesign --verify --verbose=2 /Applications/AtomCrafter.app
```

`code object is not signed at all` means this install is unsigned (`pnpm dist:mac:unsigned` or a release without `MAC_CSC_LINK` / `MAC_CSC_KEY_PASSWORD`).

The release workflow is triggered by a `v*` tag push to `atom-crafter`. It:

1. Pre-creates a **draft** release on `atom-crafter-releases`
2. Builds Mac and Windows in parallel, uploading assets to that draft
3. Publishes the release only once `latest-mac.yml` and `latest.yml` are both present

A partial failure leaves a stale draft on `atom-crafter-releases` and an orphaned tag on `atom-crafter`.

---

## Re-releasing a failed version

Run these commands in order. Steps 1–2 clean up `atom-crafter-releases`; steps 3–5 reset the tag on `atom-crafter` and re-trigger CI.

```bash
# 1. Delete the stale draft release on atom-crafter-releases
gh release delete v0.1.X --repo apexshift/atom-crafter-releases --yes

# 2. Delete the remote tag on atom-crafter
git push origin :refs/tags/v0.1.X

# 3. Delete the local tag
git tag -d v0.1.X

# 4. Re-tag at current HEAD (must include the fix that caused the re-release)
git tag v0.1.X

# 5. Push the new tag to trigger the release workflow
git push origin v0.1.X
```

---

## Common failure causes

### `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`

pnpm enforces a 24-hour minimum age on packages before installing them. This fires when a `chore: updated outdated packages` commit lands on the same day as a release and pulls in freshly-published packages.

**Diagnose:**

```bash
gh run view <run-id> --repo apexshift/atom-crafter --log-failed | grep "MINIMUM_RELEASE_AGE"
```

**Fix A — add to exclusion list (permanent, per-package):**

Add the offending package glob to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`:

```yaml
minimumReleaseAgeExclude:
  - electron-to-chromium@1.5.424
  - "@rolldown/*"
```

Commit, then follow the [re-release steps](#re-releasing-a-failed-version) above.

**Fix B — wait it out:**

Wait until the packages are 24 hours old (check the publication timestamp in the error output), then re-trigger CI without a code change by following the re-release steps.

### Asset verification failure (`missing latest-mac.yml` / `missing latest.yml`)

The `publish` job checks both platform assets are present before making the release live. If one build job fails or times out, the publish step will refuse and exit 1.

**Diagnose:** Check which of `build-mac` or `build-windows` failed:

```bash
gh run view <run-id> --repo apexshift/atom-crafter
```

Fix the underlying build failure, then follow the re-release steps.

### Parallel-job race condition (duplicate draft releases)

Resolved in CI (`pre-create draft release` job runs before both build jobs). If this reappears, check that `build-mac` and `build-windows` both declare `needs: create-release` in `release.yml`.

---

## Inspecting a live run

```bash
# Summary of all jobs and their status
gh run view <run-id> --repo apexshift/atom-crafter

# Full logs for failed steps only
gh run view <run-id> --repo apexshift/atom-crafter --log-failed

# List recent workflow runs
gh run list --repo apexshift/atom-crafter --workflow release.yml
```

---

## Inspecting releases on atom-crafter-releases

```bash
# List all releases (drafts included)
gh release list --repo apexshift/atom-crafter-releases

# View a specific release and its assets
gh release view v0.1.X --repo apexshift/atom-crafter-releases

# Delete a stale draft
gh release delete v0.1.X --repo apexshift/atom-crafter-releases --yes
```

---

## Cleaning up stale tags

```bash
# List all local tags
git tag -l

# Delete a remote tag
git push origin :refs/tags/vX.Y.Z

# Delete a local tag
git tag -d vX.Y.Z
```
