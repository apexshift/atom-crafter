// Settings hosts instance props + Content only (#393). Prop schema lives on
// the left Prop Schema rail while a definition is open. Nested selection
// while drilled in gets a definition › instance trail and Open schema CTA.

import React from 'react';
import { clickNote } from '../ui/sound.js';
import './SettingsPane.css';

export type NestedTrail = {
  /** Open definition file label, e.g. Button.astro. */
  definitionLabel: string;
  /** Nested instance name, e.g. Icon. */
  instanceLabel: string;
};

export type SettingsPaneProps = {
  /** Present while drilled into a definition with a nested instance selected. */
  nestedTrail?: NestedTrail | null;
  /** Drill into the nested instance's definition (Open schema). */
  onOpenSchema?: () => void;
  children: React.ReactNode;
};

export default function SettingsPane({
  nestedTrail = null,
  onOpenSchema,
  children,
}: SettingsPaneProps) {
  return (
    <div className="settings-pane">
      {nestedTrail && (
        <div className="settings-nested-chrome">
          <div className="settings-nested-trail" aria-label="Definition and instance">
            <span className="settings-nested-def">{nestedTrail.definitionLabel}</span>
            <span className="settings-nested-sep" aria-hidden="true">
              ›
            </span>
            <span className="settings-nested-inst">{nestedTrail.instanceLabel} instance</span>
          </div>
          {onOpenSchema && (
            <button
              type="button"
              className="settings-open-schema"
              onClick={() => {
                clickNote();
                onOpenSchema();
              }}
            >
              Open {nestedTrail.instanceLabel} Component Props
            </button>
          )}
        </div>
      )}
      <div className="settings-pane-body">{children}</div>
    </div>
  );
}
