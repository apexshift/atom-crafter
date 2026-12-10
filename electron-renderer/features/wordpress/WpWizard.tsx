// consumer: Welcome screen wizard — WordPress Headless project creation flow
import React, { useState } from 'react';
import { cleanError } from '../../app/cleanError.js';
import { ipc } from '../../platform/ipc';
import type { WpContentTypeRef } from '../../../shared/ipcContracts';
import { WarnIcon } from '../../primitives/icons/index.ts';

const NAME_PATTERN = /^[A-Za-z0-9._-]+$/;
const NAME_MAX = 255;

export type WpWizardProps = {
  parentPath: string;
  onClose: () => void;
  onDone: (projectPath: string) => void;
};

type WpErrorKind = 'invalid-url' | 'host-unreachable' | 'not-wordpress' | 'no-public-types';

function errorMessage(kind: WpErrorKind): string {
  switch (kind) {
    case 'invalid-url': return 'Invalid URL format.';
    case 'host-unreachable': return 'Host is unreachable. Check the URL and try again.';
    case 'not-wordpress': return 'WordPress was not detected at that URL.';
    case 'no-public-types': return 'No public content types found on this site.';
  }
}

function isValidUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

type Phase =
  | { step: 'name' }
  | { step: 'url'; error?: WpErrorKind | null }
  | { step: 'testing' }
  | { step: 'checklist'; url: string; contentTypes: WpContentTypeRef[] }
  | { step: 'confirm'; url: string; contentTypes: WpContentTypeRef[]; selected: WpContentTypeRef[] }
  | { step: 'creating'; url: string; contentTypes: WpContentTypeRef[]; selected: WpContentTypeRef[] };

export default function WpWizard({ parentPath, onClose, onDone }: WpWizardProps) {
  const [phase, setPhase] = useState<Phase>({ step: 'name' });
  const [name, setName] = useState('my-wp-site');
  const [urlInput, setUrlInput] = useState('');
  const [checkedTypes, setCheckedTypes] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<string | null>(null);

  const cleanName = name.trim();
  const nameInvalid = !cleanName || cleanName.length > NAME_MAX || !NAME_PATTERN.test(cleanName);
  const resolvedPath = `${parentPath}/${cleanName || 'my-wp-site'}`;

  // ── Step 1: Name ──────────────────────────────────────────────────────────

  const proceedToUrl = () => {
    if (nameInvalid) return;
    setPhase({ step: 'url' });
    setUrlInput('');
    setFailed(null);
  };

  // ── Step 2: URL + test ────────────────────────────────────────────────────

  const startTest = async () => {
    if (!isValidUrl(urlInput)) {
      setPhase({ step: 'url', error: 'invalid-url' });
      return;
    }
    setPhase({ step: 'testing' });
    const result = await ipc.wordpress.test({ url: urlInput });
    if (!result.ok) {
      setPhase({ step: 'url', error: 'host-unreachable' });
      return;
    }
    const inner = result.value;
    if (!inner.ok) {
      setPhase({ step: 'url', error: inner.kind });
      return;
    }
    const all = new Set(inner.contentTypes.map((t: WpContentTypeRef) => t.restBase));
    setCheckedTypes(all);
    setPhase({ step: 'checklist', url: urlInput, contentTypes: inner.contentTypes });
  };

  // ── Step 3: Checklist → confirm ───────────────────────────────────────────

  const proceedToConfirm = () => {
    if (phase.step !== 'checklist') return;
    const selected = phase.contentTypes.filter((t) => checkedTypes.has(t.restBase));
    setPhase({ step: 'confirm', url: phase.url, contentTypes: phase.contentTypes, selected });
  };

  // ── Step 4: Create ────────────────────────────────────────────────────────

  const createProject = async () => {
    if (phase.step !== 'confirm') return;
    const { url, contentTypes, selected } = phase;
    setPhase({ step: 'creating', url, contentTypes, selected });
    setFailed(null);
    const result = await ipc.wordpress.scaffoldProject({
      name: cleanName,
      parentPath,
      url: phase.url,
      contentTypes: phase.selected,
    });
    if (!result.ok) {
      setFailed(cleanError(result.error));
      setPhase({ step: 'confirm', url, contentTypes, selected });
      return;
    }
    onDone(result.value.projectPath);
  };

  const isRunning = phase.step === 'testing' || phase.step === 'creating';

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !isRunning && onClose()}
    >
      <div
        className="modal new-project-modal"
        role="dialog"
        aria-modal="true"
        aria-label="New WordPress Headless Project"
      >
        <div className="modal-header">New WordPress Headless Project</div>

        <div className="modal-body">
          {/* ── Step 1: Name ─────────────────────────────────────────── */}
          {phase.step === 'name' && (
            <>
              <label className="starter-field">
                <span>Site name</span>
                <input
                  autoFocus
                  value={name}
                  spellCheck={false}
                  maxLength={NAME_MAX}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !nameInvalid) proceedToUrl();
                  }}
                />
              </label>
              <div className="new-project-dir" title={resolvedPath}>
                {resolvedPath}
              </div>
            </>
          )}

          {/* ── Step 2: URL ───────────────────────────────────────────── */}
          {(phase.step === 'url' || phase.step === 'testing') && (
            <div className="ds-setup__step">
              {phase.step === 'url' && phase.error && (
                <div className="ds-inline-error" role="alert">
                  <WarnIcon size={12} /> {errorMessage(phase.error)}
                </div>
              )}
              <label className="ds-field-label">WordPress site URL</label>
              <input
                className="ds-url-input"
                type="url"
                autoFocus
                placeholder="https://your-site.com"
                value={urlInput}
                disabled={phase.step === 'testing'}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void startTest(); }}
              />
            </div>
          )}

          {/* ── Step 3: CPT checklist ─────────────────────────────────── */}
          {phase.step === 'checklist' && (
            <div className="ds-setup__step">
              <div className="ds-setup__success">
                Connected to <strong>{phase.url}</strong>
              </div>
              <label className="ds-field-label">Content types to include</label>
              {phase.contentTypes.map((t) => (
                <label key={t.restBase} className="ds-type-row">
                  <input
                    type="checkbox"
                    checked={checkedTypes.has(t.restBase)}
                    onChange={(e) => {
                      const next = new Set(checkedTypes);
                      if (e.target.checked) next.add(t.restBase); else next.delete(t.restBase);
                      setCheckedTypes(next);
                    }}
                  />
                  <span>{t.label}</span>
                  <code className="ds-type-rest">{t.restBase}</code>
                </label>
              ))}
            </div>
          )}

          {/* ── Step 4: Confirm ───────────────────────────────────────── */}
          {(phase.step === 'confirm' || phase.step === 'creating') && (
            <div className="ds-setup__step">
              <div className="ds-setup__success">
                <strong>{cleanName}</strong> → {phase.url}
              </div>
              {phase.selected.length > 0 && (
                <>
                  <label className="ds-field-label">Content types</label>
                  {phase.selected.map((t) => (
                    <div key={t.restBase} className="ds-type-row">
                      <span>{t.label}</span>
                      <code className="ds-type-rest">{t.restBase}</code>
                    </div>
                  ))}
                </>
              )}
              {phase.step === 'creating' && (
                <div className="props-empty">Creating project…</div>
              )}
            </div>
          )}

          {failed && <div className="error-text">{failed}</div>}
        </div>

        {/* ── Footer ──────────────────────────────────────────────────── */}
        <div className="modal-footer">
          {phase.step === 'name' && (
            <>
              <button type="button" className="ghost" onClick={onClose}>Cancel</button>
              <button
                type="button"
                className="primary"
                disabled={nameInvalid}
                onClick={proceedToUrl}
              >
                Next
              </button>
            </>
          )}

          {(phase.step === 'url' || phase.step === 'testing') && (
            <>
              <button type="button" className="ghost" onClick={() => setPhase({ step: 'name' })} disabled={phase.step === 'testing'}>
                Back
              </button>
              <button
                type="button"
                className="primary"
                disabled={phase.step === 'testing' || !urlInput.trim()}
                onClick={() => void startTest()}
              >
                {phase.step === 'testing' ? 'Connecting…' : 'Connect'}
              </button>
            </>
          )}

          {phase.step === 'checklist' && (
            <>
              <button type="button" className="ghost" onClick={() => setPhase({ step: 'url' })}>Back</button>
              <button type="button" className="primary" onClick={proceedToConfirm}>
                Next
              </button>
            </>
          )}

          {phase.step === 'confirm' && (
            <>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setPhase({ step: 'checklist', url: phase.url, contentTypes: phase.contentTypes });
                }}
              >
                Back
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => void createProject()}
              >
                {failed ? 'Try again' : 'Create Project'}
              </button>
            </>
          )}

          {phase.step === 'creating' && (
            <>
              <button type="button" className="ghost" disabled>Back</button>
              <button type="button" className="primary" disabled>Creating…</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
