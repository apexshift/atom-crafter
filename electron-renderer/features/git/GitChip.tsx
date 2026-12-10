import React, { useCallback, useEffect, useRef, useState } from 'react';
import { cleanError } from '../../app/cleanError.js';
import { BranchIcon, CheckIcon, ExternalIcon, CloseIcon } from '../../primitives/icons/index.ts';
import { branchNameError, sanitizeBranchName } from './branchName.js';
import { mergeBranchAction, deleteBranchAction, tidyUp, type MergeConflictPayload } from './gitActions.js';
import { leaveChangesAndSwitch, commitThenSwitch } from './branchSwitch.ts';
import { runGitPublishWorkflow } from './gitPublishWorkflow.ts';
import FileBrowser from '../../primitives/ui/FileBrowser.jsx';
import BranchActions from '../../primitives/ui/BranchActions.jsx';
import useDismiss from '../../primitives/ui/useDismiss.js';
import { ipc, type GitDescribedFile, type GitInfo, type GitResolveMergeRequest } from '../../platform/ipc';
import ShortcutTooltip from '../../primitives/shortcuts/ShortcutTooltip.tsx';
import MergeConflictModal from './MergeConflictModal.tsx';
import PublishModal, { type PublishRequest } from './PublishModal.tsx';
import SwitchBranchModal from './SwitchBranchModal.tsx';
import { type ConflictChoices, type WireConflictResult, type WireMergeClash } from './gitConflictModel';
import type { Toast } from '../../../engine/page/pageModel.js';

// owner/repo out of any GitHub remote form (https or ssh), for display.
const repoSlug = (url: unknown) => {
  const m = String(url || '').match(/github\.com[:/]+([^/]+\/[^/]+?)(?:\.git)?$/i);
  return m ? m[1] : url;
};
const webUrl = (url: unknown) => {
  const slug = repoSlug(url);
  return slug && slug !== url ? `https://github.com/${slug}` : String(url || '');
};

export interface GitChipProject {
  path: string;
  name?: string;
}

export type ShowToast = (msg: string, kind?: Toast['kind']) => void;

export interface GitChipProps {
  project: GitChipProject;
  showToast: ShowToast;
  flushSave: () => void | Promise<void>;
  onWorktreeChanged?: () => void | Promise<void>;
  commitRequest?: number;
}

interface SwitchPending {
  branch: string;
  files: string[];
}

function isWireMergeClash(value: unknown): value is WireMergeClash {
  if (!value || typeof value !== 'object') return false;
  return typeof Reflect.get(value, 'path') === 'string';
}

/** Narrow a merge-conflict IPC payload to the shape MergeConflictModal expects. */
function asWireConflict(value: MergeConflictPayload): WireConflictResult | null {
  if (value.conflicted !== true) return null;
  if (typeof value.branch !== 'string' || typeof value.from !== 'string') return null;
  // Runtime conflict payloads carry clash objects in `files`, not path strings.
  const filesUnknown: unknown = Reflect.get(value, 'files');
  if (!Array.isArray(filesUnknown)) return null;
  const files: WireMergeClash[] = [];
  for (const item of filesUnknown) {
    if (!isWireMergeClash(item)) return null;
    files.push(item);
  }
  const result: WireConflictResult = {
    ok: false,
    conflicted: true,
    branch: value.branch,
    from: value.from,
    files,
  };
  if (value.deleteAfter === true) result.deleteAfter = true;
  return result;
}

/**
 * The resolve-merge IPC contract types choices as ours/theirs only, but the
 * host also accepts a per-hunk ConflictPick[] (see electron/git/gitBranches.js).
 * After checking each value is one of those shapes, pass it through.
 */
function asResolveMergeChoices(choices: ConflictChoices): GitResolveMergeRequest['choices'] {
  if (choices == null) throw new Error('Invalid merge choice');
  if (typeof choices !== 'object') throw new Error('Invalid merge choice');
  if (Array.isArray(choices)) throw new Error('Invalid merge choice');
  for (const value of Object.values(choices)) {
    if (value === 'ours' || value === 'theirs') continue;
    if (Array.isArray(value)) continue;
    throw new Error('Invalid merge choice');
  }
  return choices as GitResolveMergeRequest['choices'];
}

// Branch/status chip in the title bar. Opens a dropdown with branch
// switching, branch creation, commit + push, and GitHub publishing.
export default function GitChip({ project, showToast, flushSave, onWorktreeChanged, commitRequest }: GitChipProps) {
  const [info, setInfo] = useState<GitInfo | null>(null);
  const [open, setOpen] = useState(false);
  const [commitMsg, setCommitMsg] = useState('');
  const [newBranch, setNewBranch] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Label of the action in flight, or null. Doubles as the busy flag so the
  // chip itself can say what it's doing while the dropdown is closed.
  const [busy, setBusy] = useState<string | null>(null);
  const working = busy !== null;
  const [showPublish, setShowPublish] = useState(false);
  const [switchTo, setSwitchTo] = useState<SwitchPending | null>(null); // branch awaiting a dirty-tree decision
  const [conflict, setConflict] = useState<WireConflictResult | null>(null); // {branch, from, files:[{path,ours,theirs}]}
  // Which files this commit will include. `null` means "all of them", which is
  // what the button has always done — the list only appears once someone opens
  // it, so the common case is unchanged and picking is a thing you go and do.
  const [picked, setPicked] = useState<string[] | null>(null);
  const [changed, setChanged] = useState<GitDescribedFile[]>([]);
  const [picking, setPicking] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const commitRef = useRef<(() => void) | null>(null);

  const refresh = async (): Promise<GitInfo | null> => {
    const result = await ipc.git.info(project.path);
    if (!result.ok) return null;
    setInfo(result.value);
    return result.value;
  };

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15000);
    return () => clearInterval(t);
  }, [project.path]);

  // Closes on a click anywhere else — including into the canvas, which is an
  // iframe and so raises its clicks in a document this one never hears. See
  // useDismiss.
  useDismiss(
    wrapRef,
    open,
    useCallback(() => setOpen(false), [])
  );

  // The full list, not the capped summary git:info carries for the chip: a
  // file missing from this list is a file that silently cannot be saved.
  useEffect(() => {
    if (!picking || !open) return;
    ipc.git.status({ projectPath: project.path }).then((r) => {
      if (!r.ok) {
        setChanged([]);
        return;
      }
      const f = r.value || [];
      setChanged(f);
      // Everything ticked to begin with, so opening the list and pressing
      // save does what pressing save without opening it would have done.
      setPicked((cur) => (cur === null ? f.map((x) => x.path) : cur));
    });
  }, [picking, open, project.path, info?.dirty, info?.head]);

  const act = async (
    fn: () => Promise<unknown>,
    successMsg: string | null,
    label = 'Working…',
  ): Promise<boolean> => {
    setBusy(label);
    setError(null);
    try {
      await flushSave();
      await fn();
      await refresh();
      // Checkout/pull rewrite the working tree — re-read what's open so the
      // editor and preview show the branch that's actually checked out.
      if (onWorktreeChanged) await onWorktreeChanged();
      if (successMsg) showToast(successMsg, 'success');
    } catch (err: unknown) {
      const msg = cleanError(err);
      // A failed branch switch leaves you on the branch you were already on,
      // so this has to stay on screen — a toast that fades is how edits end
      // up on the wrong branch without anyone noticing.
      setError(msg);
      setOpen(true);
      showToast(msg, 'error');
      setBusy(null);
      return false;
    }
    setBusy(null);
    return true;
  };

  // Just switch.
  //
  // Git carries uncommitted work across a switch by itself whenever the files
  // involved do not differ between the two branches, which is nearly always.
  // Asking first turned that ordinary case into a dialog about a problem that
  // was not going to happen.
  //
  // It still matters that the work moved — this editor saves to disk
  // constantly, so changes following you to another branch is exactly how they
  // get committed somewhere they do not belong. That is said afterwards, in
  // the toast, rather than asked beforehand.
  //
  // The question only gets put when git refuses, which it does cleanly and
  // without moving HEAD, and only for the files it names.
  const requestSwitch = (branch: string) => {
    if (!info || branch === info.branch) return;
    const wasDirty = info.dirty;
    setOpen(false);
    act(
      async () => {
        const checkoutResult = await ipc.git.checkout({ projectPath: project.path, branch });
        if (!checkoutResult.ok) throw new Error(checkoutResult.error.message);
        const r = checkoutResult.value;
        if (r?.blocked) {
          // These files differ between the branches, so the work genuinely
          // cannot come along. Now there is something to decide.
          setSwitchTo({ branch, files: r.files || [] });
          setOpen(true);
          return;
        }
        if (r?.error) showToast(r.error, 'error');
        else if (r?.restored) showToast(`Picked your changes back up on ${branch}`, 'success');
        else if (wasDirty) showToast(`On ${branch} — your changes came with you`, 'success');
        else showToast(`Switched to ${branch}`, 'success');
      },
      null,
      'Switching…'
    );
  };

  // Leave the work where it was written and pick it up again on the way back.
  // No commit, nothing carried onto a branch it does not belong to.
  const parkThenSwitch = (branch: string) => {
    const from = info?.branch ?? '';
    return act(
      async () => {
        const r = await leaveChangesAndSwitch(project.path, branch);
        // The switch worked; anything else to say is about the changes.
        if (r?.error) showToast(r.error, 'error');
        else if (r?.restored) showToast(`Picked your changes back up on ${branch}`, 'success');
        return r;
      },
      `On ${branch} — your changes are waiting on ${from}`,
      'Switching…'
    );
  };

  // Both live in gitActions.js — the History panel offers the same two, and
  // they should ask the same questions in the same words wherever they are.
  // `act` is what differs: it is this component's busy state and error box.
  const mergeBranch = (branch: string) => {
    if (!info) return;
    mergeBranchAction({
      projectPath: project.path,
      branch,
      into: info.branch ?? '',
      trunk: info.trunk,
      run: (fn, label) => { void act(fn, null, label); },
      showToast,
      onConflict: (r) => {
        const wire = asWireConflict(r);
        if (wire) {
          setConflict(wire);
          setOpen(false);
        }
      },
    });
  };

  const deleteBranch = (branch: string) => {
    if (!info) return;
    deleteBranchAction({
      projectPath: project.path,
      branch,
      parked: (info.parked || []).includes(branch),
      run: (fn, label) => { void act(fn, null, label); },
      showToast,
    });
  };

  const commitFirstThenSwitch = (branch: string, message: string) => {
    const from = info?.branch ?? '';
    return act(
      async () => {
        await commitThenSwitch(project.path, branch, message);
      },
      `Committed to ${from}, now on ${branch}`,
      'Committing…'
    );
  };

  // Publishing is driven from the modal so it can show each step and keep the
  // form (and any error) in place instead of closing on a fire-and-forget.
  const publish = async ({ repoName, isPrivate, onStep }: PublishRequest): Promise<string | null> => {
    setBusy('Publishing…');
    try {
      await flushSave();
      const state = await refresh();
      if (!state) throw new Error('Could not read git status.');
      const result = await runGitPublishWorkflow({
        projectPath: project.path,
        repoName,
        isPrivate,
        isRepo: !!state.isRepo,
        dirty: !!state.dirty,
        branch: state.branch || 'main',
        onStep,
      });
      if (!result.ok) throw new Error(result.error.message);
      await refresh();
      return result.value || null;
    } finally {
      setBusy(null);
    }
  };

  // Everything is `paths: undefined` — the same call the button has always
  // made. Only a list narrowed by hand is sent as one.
  const allPicked = !picking || picked === null || picked.length === changed.length;
  const commit = () => {
    const message = commitMsg.trim() || 'Update from AtomCrafter';
    const paths = allPicked ? undefined : picked ?? undefined;
    setCommitMsg('');
    act(
      async () => {
        const r = await ipc.git.commit({ projectPath: project.path, message, paths });
        if (!r.ok) throw new Error(r.error.message);
        return r.value;
      },
      paths ? `Saved ${paths.length} file${paths.length === 1 ? '' : 's'}` : 'Changes committed',
      'Committing…'
    ).then(() => {
      setPicked(null);
      setPicking(false);
    });
  };

  // Keep commitRef in sync with the latest render-scope commit closure, so the
  // shortcut effect below can call it without a stale capture.
  commitRef.current = commit;

  // global-shortcut: ⌘⇧G triggers a commit when the tree is dirty and idle.
  // Must be before the early returns so React calls the same number of hooks
  // on every render (Rules of Hooks).
  useEffect(() => {
    if (!commitRequest || !info?.dirty || working) return;
    commitRef.current?.();
  }, [commitRequest, info?.dirty, working]);

  if (!info) return null;

  if (!info.isRepo) {
    return (
      <button
        className="git-chip"
        disabled={working}
        onClick={() =>
          act(
            async () => {
              const r = await ipc.git.init(project.path);
              if (!r.ok) throw new Error(r.error.message);
              return r.value;
            },
            'Initialized git repository',
            'Initializing…'
          )
        }
      >
        {working ? <span className="mini-spinner" /> : <BranchIcon size={12} />}
        {working ? busy : 'Initialize Git'}
      </button>
    );
  }

  const branch = info.branch ?? '';
  const branches = info.branches ?? [];
  const remote = info.remote ?? null;

  // Three distinct states, because "0 commits ahead" and "never pushed" mean
  // very different things — see hasUpstream in git:info.
  const ahead = info.ahead ?? 0;
  const pushLabel = !info.hasUpstream
    ? `Push ${branch} to origin`
    : ahead > 0
      ? `Push ${ahead} commit${ahead === 1 ? '' : 's'}`
      : 'Everything pushed';
  const canPush = info.hasUpstream ? ahead > 0 : true;
  // Why this name can't be created, or null. Checked against the branches that
  // exist, so "already taken" is caught here rather than by git.
  const branchError = branchNameError(newBranch, branches);

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <button
        className={`git-chip ${working ? 'busy' : ''}`}
        onClick={() => {
          setOpen((o) => !o);
          void refresh();
        }}
      >
        {working ? (
          <>
            <span className="mini-spinner" />
            {busy}
          </>
        ) : (
          <>
            <BranchIcon size={12} />
            <span className={`dot ${info.dirty ? 'dirty' : ''}`} />
            {branch}
            {ahead > 0 && <span style={{ color: 'var(--color-text-tertiary)' }}>↑{ahead}</span>}
          </>
        )}
      </button>

      {open && (
        <div className="dropdown">
          {error && (
            <div className="git-error">
              {error}
              <button className="ghost" title="Dismiss" onClick={() => setError(null)}>
                <CloseIcon size={11} />
              </button>
            </div>
          )}
          <h3>Branches</h3>
          {branches.map((b) => (
            <div
              key={b}
              className={`list-item ${b === branch ? 'active' : ''}`}
              onClick={() => requestSwitch(b)}
            >
              <span className="icon" style={{ width: 14 }}>
                {b === branch ? <CheckIcon size={12} /> : null}
              </span>
              <span className="label">{b}</span>
              {(info.parked || []).includes(b) && b !== branch && (
                <span className="branch-parked" title="Changes waiting on this branch">
                  changes waiting
                </span>
              )}
              <BranchActions
                branch={b}
                current={branch}
                trunk={info.trunk}
                disabled={working}
                onMerge={mergeBranch}
                onDelete={deleteBranch}
              />
            </div>
          ))}
          {/* The rules git checks are checked here instead, where the name is
              being typed: a character it refuses never lands in the field, and
              what's left — the shape of the whole name, a name already taken —
              is said before Enter does anything. Sending it and reporting back
              "fatal: 'my branch' is not a valid branch name" loses the name and
              explains it in git's words. */}
          <div className="dropdown-row">
            <input
              placeholder="new-branch-name"
              value={newBranch}
              aria-invalid={!!branchError}
              onChange={(e) => setNewBranch(sanitizeBranchName(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newBranch.trim() && !branchError) {
                  const name = newBranch.trim();
                  setNewBranch('');
                  void act(
                    () =>
                      (async () => {
                        const r = await ipc.git.checkout({
                          projectPath: project.path,
                          branch: name,
                          create: true,
                        });
                        if (!r.ok) throw new Error(r.error.message);
                        return r.value;
                      })(),
                    `Created branch ${name}`,
                    'Creating branch…'
                  );
                }
              }}
            />
          </div>
          {branchError && <div className="git-hint">{branchError}</div>}

          <div className="divider" />
          <h3>Commit</h3>
          <div className="dropdown-row" style={{ flexDirection: 'column', gap: 6 }}>
            <input
              placeholder="Commit message"
              value={commitMsg}
              onChange={(e) => setCommitMsg(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && info.dirty && !working) commit();
              }}
            />
            {/* The list is closed by default. Someone who just wants to save
                everything should never have to look at a file list to do it —
                that is the whole difference between this and a git client. */}
            {info.dirty && (
              <button
                className="git-pick-toggle"
                onClick={() => setPicking((v) => !v)}
              >
                {picking ? 'Commit everything instead' : 'Choose what to commit…'}
              </button>
            )}

            {picking && info.dirty && (
              <div className="git-pick">
                {/* The same browser the History panel shows, in picking mode.
                    Only the changed files here: committing is about what has
                    changed, and the rest of the project would be a haystack
                    around the needle. */}
                <FileBrowser
                  files={changed}
                  selectable
                  selected={picked || []}
                  onSelect={setPicked}
                  emptyMessage="Nothing has changed."
                  autoFocusSearch
                />
              </div>
            )}

            <ShortcutTooltip commandId="gitCommit" side="top">
              <button
                className="primary"
                disabled={working || !info.dirty || (picking && !(picked || []).length)}
                onClick={commit}
              >
                {/* When the list is open and everything happens to be ticked,
                    "Commit all changes" is true but reads as if the picking was
                    ignored. Say the count instead — it matches what is on
                    screen. */}
                {!info.dirty
                  ? 'Nothing to commit'
                  : !picking
                    ? 'Commit all changes'
                    : `Commit ${(picked || []).length} file${(picked || []).length === 1 ? '' : 's'}`}
              </button>
            </ShortcutTooltip>
          </div>

          <div className="divider" />
          <h3>GitHub</h3>
          <div className="dropdown-row" style={{ flexDirection: 'column', gap: 6 }}>
            {remote ? (
              <>
                <button
                  className="repo-link"
                  title={`Open ${repoSlug(remote)} on GitHub`}
                  onClick={() => {
                    void ipc.shell.openExternal(webUrl(remote)).then((r) => {
                      if (!r.ok) showToast(r.error.message, 'error');
                    });
                  }}
                >
                  <span className="repo-slug">{String(repoSlug(remote))}</span>
                  <ExternalIcon size={11} />
                </button>
                <button
                  className="primary"
                  disabled={working || !canPush}
                  onClick={() =>
                    void act(
                      () =>
                        (async () => {
                          const r = await ipc.git.push({ projectPath: project.path, branch });
                          if (!r.ok) throw new Error(r.error.message);
                          return r.value;
                        })(),
                      `Pushed ${branch} to origin`,
                      'Pushing…'
                    )
                  }
                >
                  {pushLabel}
                </button>
                {info.dirty && (
                  <div className="hint-text">
                    You have uncommitted changes — commit them first to include them.
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="hint-text">
                  This project isn’t on GitHub yet.
                </div>
                <button
                  className="primary"
                  disabled={working}
                  onClick={() => {
                    setOpen(false);
                    setShowPublish(true);
                  }}
                >
                  Publish to GitHub…
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {conflict && (
        <MergeConflictModal
          conflict={conflict}
          busy={busy}
          onCancel={() => setConflict(null)}
          onResolve={async (choices) => {
            const done = await act(
              async () => {
                const resolveResult = await ipc.git.resolveMerge({
                  projectPath: project.path,
                  branch: conflict.branch,
                  choices: asResolveMergeChoices(choices),
                });
                if (!resolveResult.ok) throw new Error(resolveResult.error.message);
                const r = resolveResult.value;
                // The tidy-up was chosen back when the merge was started, before
                // anyone knew it would clash. It still applies now it is settled.
                if (conflict.deleteAfter) {
                  await tidyUp({
                    projectPath: project.path,
                    branch: conflict.branch,
                    into: r.into ?? conflict.from,
                    changed: true,
                    showToast,
                  });
                } else {
                  showToast(`Merged ${conflict.branch} into ${r.into}`, 'success');
                }
              },
              null,
              'Merging…'
            );
            if (done) setConflict(null);
          }}
        />
      )}

      {switchTo && (
        <SwitchBranchModal
          from={branch}
          to={switchTo.branch}
          files={switchTo.files}
          busy={busy}
          onCancel={() => setSwitchTo(null)}
          onLeaveHere={async () => {
            if (await parkThenSwitch(switchTo.branch)) setSwitchTo(null);
          }}
          onCommitFirst={async (message) => {
            if (await commitFirstThenSwitch(switchTo.branch, message)) setSwitchTo(null);
          }}
        />
      )}

      {showPublish && (
        <PublishModal
          defaultName={project.name ?? ''}
          branch={branch}
          onClose={() => setShowPublish(false)}
          onPublish={publish}
          openExternal={(u) => {
            void ipc.shell.openExternal(u).then((r) => {
              if (!r.ok) showToast(r.error.message, 'error');
            });
          }}
        />
      )}
    </div>
  );
}
