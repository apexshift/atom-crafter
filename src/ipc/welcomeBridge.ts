// Typed renderer-side wrappers for welcome-screen project creation.
// Keeps NewProjectWizard / StarterWizard off the raw avb channel names and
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
  return (window as any).bridge.createAstroProject({
    dir: opts.directory,
    template: opts.template,
    install: opts.install,
    git: opts.git,
    ai: opts.ai,
  });
}

/** Scaffolds a starter site named `name` under `parentPath`. */
export function createStarterProject(
  parentPath: string,
  name: string
): Promise<CreateStarterProjectResult> {
  return (window as any).bridge.createStarter({ parentPath, name });
}

/** Streams create-process stdout/stderr chunks; returns an unsubscribe. */
export function subscribeCreateLog(callback: (chunk: string) => void): () => void {
  return (window as any).bridge.onCreateLog((chunk: unknown) => {
    callback(typeof chunk === 'string' ? chunk : String(chunk));
  });
}
