import React, { useEffect, useState } from 'react';
import { LayersIcon, CloseIcon, AppLogoIcon } from '../icons/index.ts';
import WelcomeBackground from '../ui/WelcomeBackground.jsx';
import { ipc } from '../ipc/ipc';
import type { Toast } from '../page/pageModel.ts';
import NewProjectWizard from './NewProjectWizard.tsx';
import StarterWizard from './StarterWizard.tsx';
import WpWizard from './WpWizard.tsx';
import { WelcomeActionsPrototype } from './welcome-prototype/WelcomeActionsPrototype.tsx';

export interface RecentProject {
  path: string;
  name: string;
  thumb?: string | null;
  stale?: boolean;
  canRefresh?: boolean;
}

export interface WelcomeScreenProps {
  onOpen: (projectPath: string) => void;
  setBusy: (message: string | null) => void;
  showToast: (msg: string, kind?: Toast['kind']) => void;
}

function isRecentProject(value: unknown): value is RecentProject {
  if (!value || typeof value !== 'object') return false;
  if (!('path' in value) || !('name' in value)) return false;
  return typeof value.path === 'string' && typeof value.name === 'string';
}

function readRecents(value: unknown): RecentProject[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecentProject);
}

export default function WelcomeScreen({ onOpen, showToast }: WelcomeScreenProps) {
  const [error, setError] = useState<string | null>(null);
  const [recents, setRecents] = useState<RecentProject[]>([]);
  const [newProjectDir, setNewProjectDir] = useState<string | null>(null);
  // Where a site started from a template should go, once the folder is chosen.
  const [starterDir, setStarterDir] = useState<string | null>(null);
  // Where a WordPress Headless project should go, once the folder is chosen.
  const [wpDir, setWpDir] = useState<string | null>(null);
  // Which cards are having their picture retaken. Nothing is announced about
  // it: a thumbnail being out of date is the app's problem, not something to
  // put a badge on and ask the user to deal with.
  const [refreshing, setRefreshing] = useState<Record<string, boolean>>({});

  useEffect(() => {
    ipc.recents.list().then((r) => {
      if (!r.ok) return;
      setRecents(readRecents(r.value));
    });
  }, []);

  // A card whose site has changed since its picture was taken quietly gets a
  // new one: the home page is rendered off screen and the image swaps in when
  // it is ready (see electron/thumbs.js). One project at a time, in the order
  // they are shown, and it stops the moment this screen goes away — opening a
  // project should not be competing with a screenshot for the same machine.
  useEffect(() => {
    const stale = recents.filter((r) => r.canRefresh && (r.stale || !r.thumb));
    if (!stale.length) return undefined;
    let live = true;
    (async () => {
      for (const project of stale) {
        if (!live) return;
        setRefreshing((r) => ({ ...r, [project.path]: true }));
        try {
          const result = await ipc.recents.refreshThumb(project.path);
          if (!result.ok) continue;
          if (live && result.value?.thumb) {
            setRecents((prev) =>
              prev.map((p) =>
                p.path === project.path
                  ? { ...p, thumb: result.value.thumb, stale: !!result.value.stale }
                  : p
              )
            );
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
    // Runs when the list first arrives, not on every image that swaps in.
  }, [recents.length]);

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

  // A WordPress Headless project: a guided setup collecting the site name,
  // WordPress URL, and content types before scaffolding the project.
  const startWordpressHeadless = async () => {
    setError(null);
    const parentResult = await ipc.project.parentDialog();
    if (!parentResult.ok) {
      setError(parentResult.error.message);
      return;
    }
    const result = parentResult.value;
    if (result.canceled) return;
    if (result.error) {
      setError(result.error);
      return;
    }
    const parentPath = result.parentPath;
    if (typeof parentPath !== 'string') return;
    setWpDir(parentPath);
  };

  // A site built on Lumos: the framework's own scaffolder, run in a folder of
  // their choosing under a name of their choosing. The empty-Astro path above
  // is untouched — this is the other way in, not a replacement for it.
  const startFromLumos = async () => {
    setError(null);
    const parentResult = await ipc.project.parentDialog();
    if (!parentResult.ok) {
      setError(parentResult.error.message);
      return;
    }
    const result = parentResult.value;
    if (result.canceled) return;
    if (result.error) {
      setError(result.error);
      return;
    }
    const parentPath = result.parentPath;
    if (typeof parentPath !== 'string') return;
    setStarterDir(parentPath);
  };

  return (
    <div className="welcome">
      <WelcomeBackground />
      {/* Hero fills the space above the recents strip, centered in it. */}
      <div className="welcome-hero">
        <AppLogoIcon className="welcome-logo" />
        <p className="welcome-tagline">Visual Builder for Astro</p>
        {/* Ordered by how often each is reached for, and weighted by the
            situation the screen is in. With projects below, the rail is how
            somebody returns to one and this row is for the project that is not
            in it; on a first run there is no rail, nothing to return to, and
            the useful thing is to start a site. Two of these make a new
            project, so the plain one has to say what makes it different. */}
        {import.meta.env.DEV ? (
          <WelcomeActionsPrototype
            openExisting={openExisting}
            startFromLumos={() => void startFromLumos()}
            startWordpress={() => void startWordpressHeadless()}
            createEmpty={createNew}
          />
        ) : (
        <div className="actions">
          <div className="actions-row">
            <button className={recents.length ? 'primary' : ''} onClick={openExisting}>
              Open Project…
            </button>
            <button className={recents.length ? '' : 'primary'} onClick={startFromLumos}>
              Start from Lumos…
            </button>
          </div>
          {/* Under the two, not beside them: it is the way in for somebody who
              wants none of what the others offer, and a third button in the row
              made the choice look like three of a kind. */}
          <button className="quiet" onClick={() => void startWordpressHeadless()}>
            WordPress Headless…
          </button>
          <button className="quiet" onClick={createNew}>
            Empty Astro project…
          </button>
        </div>
        )}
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
                      setRecents((prev) => prev.filter((p) => p.path !== r.path));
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
