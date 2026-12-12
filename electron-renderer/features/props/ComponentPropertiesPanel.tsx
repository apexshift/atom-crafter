// Entry point for prop schema editing on the left Prop Schema rail (#393):
// loading / error / ready states around PropertyPanelContent. Wires
// useComponentProperties to the real IPC bridge; every IO argument can be
// overridden, which is how the tests drive it without touching the bridge.

import React from 'react';
import {
  useComponentProperties,
  type EditProperties,
  type ReadProperties,
  type ReadSource,
  type RenameProperty,
  type SubscribeFilesChanged,
} from './useComponentProperties.ts';
import PropertyPanelContent from './PropertyPanelContent.tsx';
import {
  readComponentProperties,
  editComponentProperties,
  renameComponentProperty,
} from './component-model/componentPropertiesBridge.ts';
import { ipc } from '../../platform/ipc.ts';
import './ComponentPropertiesPanel.css';

// `src:readText`'s handler (electron/project/project.ts) always resolves `rel`
// against the single globally-active project — unlike `component:properties`,
// it takes no `projectPath` of its own to honor. That's fine for the one
// case this app has (one project open at a time, `projectPath` here is
// always that project): if a caller ever passed a `projectPath` other than
// the active project, this would silently read the wrong project's file
// while `readProperties` read the right one, and the two would disagree.
async function defaultReadSource(_projectPath: string, file: string): Promise<string> {
  const result = await ipc.src.readText({ rel: file });
  if (!result.ok) throw new Error(result.error.message);
  // eslint-disable-next-line local/no-unvalidated-assertion
  return String((result.value as { text?: unknown } | undefined)?.text ?? '');
}



function defaultOnFilesChanged(cb: (files: string[]) => void): () => void {
  return ipc.fs.onChanged((data: unknown) => {
    // eslint-disable-next-line local/no-unvalidated-assertion
    const files = (data as { files?: unknown } | undefined)?.files;
    if (Array.isArray(files)) cb(files as string[]);
  });
}

export type ComponentPropertiesPanelProps = {
  projectPath: string | null;
  file: string | null;
  flushPendingWrites?: () => Promise<void>;
  onWritten?: () => void;
  readProperties?: ReadProperties;
  readSource?: ReadSource;
  editProperties?: EditProperties;
  renameProperty?: RenameProperty;
  onFilesChanged?: SubscribeFilesChanged;
};

export default function ComponentPropertiesPanel({
  projectPath,
  file,
  flushPendingWrites,
  onWritten,
  readProperties = readComponentProperties,
  readSource = defaultReadSource,
  editProperties = editComponentProperties,
  renameProperty = renameComponentProperty,
  onFilesChanged = defaultOnFilesChanged,
}: ComponentPropertiesPanelProps) {
  const { status, data, error, busy, revision, save, rename } = useComponentProperties({
    projectPath,
    file,
    readProperties,
    readSource,
    editProperties,
    renameProperty,
    onFilesChanged,
    flushPendingWrites,
    onWritten,
  });

  if (status === 'error' || (status === 'ready' && !data)) {
    return (
      <div className="panel__body__view panel-error" role="alert">
        {error ?? "Could not read this component’s props."}
      </div>
    );
  }

  if (status === 'loading' || !data) {
    return (
      <div className="panel__body__view panel-loading">
        <span className="mini-spinner" />
        <span>Loading props…</span>
      </div>
    );
  }

  return (
    <PropertyPanelContent
      key={`${file ?? ''}:${revision}`}
      data={data}
      busy={busy}
      error={error}
      save={save}
      rename={rename}
    />
  );
}
