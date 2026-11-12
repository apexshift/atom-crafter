// Typed renderer-side wrappers for welcome-screen project creation.
// Keeps NewProjectWizard / StarterWizard off the raw IPC channel names and
// maps the wizard option shape (directory) onto the host payload (dir).

export type CreateAstroProjectOptions = {
  directory: string;
  template: string;
  install: boolean;
  git: boolean;
  ai: boolean;
};

export type CreateAstroProjectResult = {
  ok: true;
  installed: boolean;
};

export type CreateStarterProjectResult = {
  projectPath: string;
};

/** Runs `npm create astro@latest` in `directory` with the wizard's answers. */
export function createAstroProject(
  opts: CreateAstroProjectOptions
): Promise<CreateAstroProjectResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, local/no-unvalidated-assertion
  return (window as any).bridge.createAstroProject({
    dir: opts.directory,
    template: opts.template,
    install: opts.install,
    git: opts.git,
    ai: opts.ai,
  });
}

/** Scaffolds an entitled Atom Design System site named `name` under `parentPath`. */
export function createAtomDesignSystemProject(
  parentPath: string,
  name: string,
  bundle: { settings: unknown; css: string },
): Promise<CreateStarterProjectResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, local/no-unvalidated-assertion
  return (window as any).bridge.createAtomDesignSystem({
    parentPath,
    name,
    settings: bundle.settings,
    css: bundle.css,
  });
}

/** Scaffolds a starter site named `name` under `parentPath`. */
export function createStarterProject(
  parentPath: string,
  name: string
): Promise<CreateStarterProjectResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, local/no-unvalidated-assertion
  return (window as any).bridge.createStarter({ parentPath, name });
}

/** Streams create-process stdout/stderr chunks; returns an unsubscribe. */
export function subscribeCreateLog(callback: (chunk: string) => void): () => void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, local/no-unvalidated-assertion
  return (window as any).bridge.onCreateLog((chunk: unknown) => {
    callback(typeof chunk === 'string' ? chunk : String(chunk));
  });
}
