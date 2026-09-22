// Settings tab context from wayfinder #261 (Variant E): one tab, two modes.
// Props edits the component's interface. Content is the instance panel
// (the existing PropsPanel, passed in as children). The bar is omitted when
// there is no component file to author — a plain element has nothing to define.

import React, { useRef, useState } from 'react';
import ComponentPropertiesPanel from './ComponentPropertiesPanel.tsx';
import type {
  EditProperties,
  ReadProperties,
  ReadSource,
  RenameProperty,
  SubscribeFilesChanged,
} from './useComponentProperties.ts';
import { clickNote } from '../ui/sound.js';
import './SettingsPane.css';

export type SettingsMode = 'props' | 'content';

const COPY: Record<SettingsMode, string> = {
  props:
    "Define the props this component accepts — name, type, default, and whether they're required.",
  content: 'Set the values passed to this component on the current page.',
};

export type SettingsPaneProps = {
  /** Absolute or project-relative path of the component whose interface Props is edited. */
  propsFile: string | null;
  projectPath: string | null;
  /** Drilled into that component's own file — start on Props. A selected instance starts on Content. */
  authoring: boolean;
  /** Filename shown while Props is active, e.g. Button.astro. */
  fileLabel: string;
  /** Usage sketch shown while Content is active, e.g. <Button>. */
  contentLabel: string;
  children: React.ReactNode;
  readProperties?: ReadProperties;
  readSource?: ReadSource;
  editProperties?: EditProperties;
  renameProperty?: RenameProperty;
  onFilesChanged?: SubscribeFilesChanged;
};

export default function SettingsPane({
  propsFile,
  projectPath,
  authoring,
  fileLabel,
  contentLabel,
  children,
  readProperties,
  readSource,
  editProperties,
  renameProperty,
  onFilesChanged,
}: SettingsPaneProps) {
  const contextKey = propsFile ? `${propsFile}:${authoring ? 'author' : 'usage'}` : '';
  const [mode, setMode] = useState<SettingsMode>(authoring && propsFile ? 'props' : 'content');
  const seen = useRef(contextKey);
  if (seen.current !== contextKey) {
    seen.current = contextKey;
    setMode(authoring && propsFile ? 'props' : 'content');
  }

  const showProps = !!propsFile && mode === 'props';
  const subject = showProps ? fileLabel : contentLabel || fileLabel;

  return (
    <div className="settings-pane">
      {propsFile && (
        <>
          <div className="settings-mode">
            <div className="settings-mode-subject">
              <span className={`settings-mode-dot is-${mode}`} />
              <span className="settings-mode-name">{subject}</span>
            </div>
            <div className="settings-mode-toggle" role="group" aria-label="Settings context">
              {(['props', 'content'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mode === id}
                  className={mode === id ? 'on' : ''}
                  onClick={() => {
                    if (mode === id) return;
                    clickNote();
                    setMode(id);
                  }}
                >
                  {id === 'props' ? 'Props' : 'Content'}
                </button>
              ))}
            </div>
          </div>
          <div className="settings-mode-note">
            <span className="settings-mode-note-mark" aria-hidden="true">i</span>
            <span>{COPY[mode]}</span>
          </div>
        </>
      )}
      <div className="settings-mode-body">
        {showProps ? (
          <ComponentPropertiesPanel
            projectPath={projectPath}
            file={propsFile}
            readProperties={readProperties}
            readSource={readSource}
            editProperties={editProperties}
            renameProperty={renameProperty}
            onFilesChanged={onFilesChanged}
          />
        ) : (
          children
        )}
      </div>
    </div>
  );
}
