import React, { useState } from 'react';
import { useLoad, useSubscription } from '../../framework';
import { LayersIcon, CloseIcon, AppLogoIcon } from '../../primitives/icons/index.ts';
import WelcomeBackground from '../../primitives/ui/WelcomeBackground.jsx';
import { ipc } from '../../platform/ipc';
import type { Toast } from '../../../engine/page/pageModel.ts';
import NewProjectWizard from './NewProjectWizard.tsx';
import StarterWizard from './StarterWizard.tsx';
import AtomDesignSystemWizard from './AtomDesignSystemWizard.tsx';
import WelcomeSplit from './WelcomeSplit.tsx';
import GithubOpenDialog from '../../features/git/GithubOpenDialog.tsx';

export interface RecentProject {
  path: string;
  name: string;
  thumb?: string | null;
  stale?: boolean;
  canRefresh?: boolean;
}

export type WelcomeWpWizardProps = {
  parentPath: string;
  onClose: () => void;
  onDone: (projectPath: string) => void;
};

export interface WelcomeScreenProps {
  onOpen: (projectPath: string) => void;
  setBusy: (message: string | null) => void;
  showToast: (msg: string, kind?: Toast['kind']) => void;
  registeredFeatureIds?: readonly string[];
  WpWizard: React.ComponentType<WelcomeWpWizardProps>;
}

function isRecentProject(value: unknown): value is RecentProject {
  if (!value || typeof value !== 'object') return false;
  if (!('path' in value) || !('name' in value)) return false;
  return typeof value.path === 'string' && typeof value.name === 'string';
}

const NO_RECENTS: RecentProject[] = [];

function readRecents(value: unknown): RecentProject[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecentProject);
}

export default function WelcomeScreen({ onOpen, showToast, registeredFeatureIds, WpWizard }: WelcomeScreenProps) {
  const [error, setError] = useState<string | null>(null);
  const [newProjectDir, setNewProjectDir] = useState<string | null>(null);
  // Where a site started from a template should go, once the folder is chosen.
  const [starterDir, setStarterDir] = useState<string | null>(null);
  const [atomDir, setAtomDir] = useState<string | null>(null);
  const [githubOpen, setGithubOpen] = useState(false);
  // Where a WordPress Headless project should go, once the folder is chosen.
  const [wpDir, setWpDir] = useState<string | null>(null);
  // Which cards are having their picture retaken. Nothing is announced about
  // it: a thumbnail being out of date is the app's problem, not something to
  // put a badge on and ask the user to deal with.
  const [refreshing, setRefreshing] = useState<Record<string, boolean>>({});
  const [thumbs, setThumbs] = useState<Record<string, Pick<RecentProject, 'thumb' | 'stale'>>>({});
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());

  const listed = useLoad(async () => {
    const r = await ipc.recents.list();
    return r.ok ? readRecents(r.value) : [];
  }, []);
  const loaded = listed.status === 'ready' ? listed.value : NO_RECENTS;
  const recents = loaded
    .filter((r) => !removed.has(r.path))
    .map((r) => (thumbs[r.path] ? { ...r, ...thumbs[r.path] } : r));

  // A card whose site has changed since its picture was taken quietly gets a
  // new one: the home page is rendered off screen and the image swaps in when
  // it is ready (see electron/thumbs.js). One project at a time, in the order
  // they are shown, and it stops the moment this screen goes away — opening a
  // project should not be competing with a screenshot for the same machine.
  useSubscription(() => {
    const stale = loaded.filter((r) => r.canRefresh && (r.stale || !r.thumb));
    let live = true;
    (async () => {
      for (const project of stale) {
        if (!live) return;
        setRefreshing((r) => ({ ...r, [project.path]: true }));
        try {
          const result = await ipc.recents.refreshThumb(project.path);
          if (!result.ok) continue;
          const thumb = result.value?.thumb;
          if (live && thumb) {
            setThumbs((prev) => ({ ...prev, [project.path]: { thumb, stale: !!result.value.stale } }));
          }
        } catch {
          // A project that will not render keeps the picture it had. There is
          // nothing here the user asked for, so there is nothing to report.
        } finally {
          if (live) setRefreshing((r) => ({ ...r, [project.path]: false }));
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [loaded]);

  const openExisting = async () => {
    setError(null);
    const openResult = await ipc.project.openDialog();
    if (!openResult.ok) {
      setError(openResult.error.message);
      return;
    }
    const result = openResult.value;
    if (result.canceled) return;
    if (result.error) {
      setError(result.error);
      return;
    }
    if (typeof result.projectPath !== 'string') return;
    onOpen(result.projectPath);
  };

  // Pick the folder first, then collect the same answers `npm create
  // astro@latest` would ask for in the terminal; the wizard runs the real CLI.
  const createNew = async () => {
    setError(null);
    const newResult = await ipc.project.newDialog();
    if (!newResult.ok) {
      setError(newResult.error.message);
      return;
    }
    const result = newResult.value;
    if (result.canceled) return;
    if (result.error) {
      setError(result.error);
      return;
    }
    if (typeof result.projectPath !== 'string') return;
    setNewProjectDir(result.projectPath);
  };

  const chooseParent = async (): Promise<string | null> => {
    const parentResult = await ipc.project.parentDialog();
    if (!parentResult.ok) {
      setError(parentResult.error.message);
      return null;
    }
    const result = parentResult.value;
    if (result.canceled || result.error) {
      if (result.error) setError(result.error);
      return null;
    }
    return typeof result.parentPath === 'string' ? result.parentPath : null;
  };

  const startAtomDesignSystem = async () => {
    setError(null);
    const parentPath = await chooseParent();
    if (parentPath) setAtomDir(parentPath);
  };

  // A WordPress Headless project: a guided setup collecting the site name,
  // WordPress URL, and content types before scaffolding the project.
  const startWordpressHeadless = async () => {
    setError(null);
    const parentPath = await chooseParent();
    if (parentPath) setWpDir(parentPath);
  };

  // A site built on Lumos: the framework's own scaffolder, run in a folder of
  // their choosing under a name of their choosing.
  const startFromLumos = async () => {
    setError(null);
    const parentPath = await chooseParent();
    if (parentPath) setStarterDir(parentPath);
  };

  return (
    <div className="welcome">
      <WelcomeBackground />
      {/* Hero fills the space above the recents strip, centered in it. */}
      <div className="welcome-hero">
        <AppLogoIcon className="welcome-logo" />
        <p className="welcome-tagline">Visual Builder for Astro</p>
        {registeredFeatureIds !== undefined && registeredFeatureIds.length > 0 && (
          <p className="welcome-tagline">Features: {registeredFeatureIds.join(', ')}</p>
        )}
        <div className="actions">
          <div className="actions-row">
            <WelcomeSplit
              split="open"
              face="Open Project…"
              onFace={() => void openExisting()}
              moreLabel="Other ways to open"
              menuLabel="Open a project"
              items={[{ label: 'Open from GitHub', onClick: () => setGithubOpen(true) }]}
            />
            <WelcomeSplit
              split="start"
              face="Atom Design System"
              accent
              onFace={() => void startAtomDesignSystem()}
              moreLabel="Other ways to start"
              menuLabel="Start a project"
              items={[
                { label: 'Atom Design System', current: true, onClick: () => void startAtomDesignSystem() },
                { label: 'Start from Lumos', onClick: () => void startFromLumos() },
                { label: 'WordPress Headless', onClick: () => void startWordpressHeadless() },
                { label: 'Empty Astro', onClick: () => void createNew() },
              ]}
            />
          </div>
        </div>
        {error && <div className="error-text">{error}</div>}
      </div>

      {recents.length > 0 && (
        <div className="recents">
          <div className="recents-title">Recent projects</div>
          <div className="recent-rail">
            {recents.map((r) => (
              <div
                key={r.path}
                className="recent-card"
                role="button"
                tabIndex={0}
                title={r.path}
                aria-label={`Open ${r.name}`}
                onClick={() => onOpen(r.path)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(r.path) } }}
              >
                <button
                  type="button"
                  className="recent-remove"
                  title="Remove from recent projects"
                  aria-label={`Remove ${r.name} from recent projects`}
                  onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
                    e.stopPropagation();
                    void ipc.recents.remove(r.path).then((res) => {
                      if (!res.ok) {
                        showToast(res.error.message, 'error');
                        return;
                      }
                      setRemoved((prev) => new Set(prev).add(r.path));
                    });
                  }}
                >
                  <CloseIcon size={11} />
                </button>
                <div className={`recent-thumb ${refreshing[r.path] ? 'busy' : ''}`}>
                  {r.thumb ? (
                    <img src={r.thumb} alt="" draggable={false} />
                  ) : (
                    <LayersIcon size={22} strokeWidth={1.2} />
                  )}
                </div>
                <div className="recent-name">{r.name}</div>
                <div className="recent-path">{r.path}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {githubOpen && (
        <GithubOpenDialog onClose={() => setGithubOpen(false)} onOpen={onOpen} />
      )}

      {atomDir && (
        <AtomDesignSystemWizard
          parentPath={atomDir}
          onClose={() => setAtomDir(null)}
          onDone={(dir) => {
            setAtomDir(null);
            showToast('Site created', 'success');
            onOpen(dir);
          }}
        />
      )}

      {starterDir && (
        <StarterWizard
          parentPath={starterDir}
          onClose={() => setStarterDir(null)}
          onDone={(dir) => {
            setStarterDir(null);
            showToast('Site created', 'success');
            onOpen(dir);
          }}
        />
      )}

      {wpDir && (
        <WpWizard
          parentPath={wpDir}
          onClose={() => setWpDir(null)}
          onDone={(dir) => {
            setWpDir(null);
            showToast('WordPress project created', 'success');
            onOpen(dir);
          }}
        />
      )}

      {newProjectDir && (
        <NewProjectWizard
          directory={newProjectDir}
          onClose={() => setNewProjectDir(null)}
          onDone={(dir) => {
            setNewProjectDir(null);
            showToast('Project created', 'success');
            onOpen(dir);
          }}
        />
      )}
    </div>
  );
}
