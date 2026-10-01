// consumer: shared layout shell for all rail-triggered panels; encodes the panel-section > panel-header + panel__body__view structure.
// Shared layout shell for rail-triggered panels. Renders the standard
// panel-section > panel-header + panel__body__view structure so each panel gets
// a consistent heading, optional action buttons, an optional notice strip,
// and a scrollable body without repeating the chrome.

import React, { type ReactNode } from 'react';

export interface PanelPaneProps {
  /** Title shown in the panel-header h2. Omit to suppress the header entirely
   *  (e.g. when a panel-internal header replaces it while editing). */
  title?: ReactNode;
  /** Buttons or controls placed in panel-header-actions on the right. */
  actions?: ReactNode;
  /** Thin status strip between the header and body (e.g. "Saving…"). */
  notice?: ReactNode;
  children: ReactNode;
  /** Extra class(es) on the root panel-section (e.g. state modifiers). */
  className?: string;
}

export default function PanelPane({
  title,
  actions,
  notice,
  children,
  className,
}: PanelPaneProps): React.JSX.Element {
  const cls = ['panel-section', 'grow', className].filter(Boolean).join(' ');
  return (
    <div className={cls}>
      {title != null && (
        <div className="panel-header">
          <h2>{title}</h2>
          {actions != null && (
            <div className="panel-header-actions">{actions}</div>
          )}
        </div>
      )}
      {notice != null && (
        <div className="panel-notice" role="status">
          {notice}
        </div>
      )}
      <div className="panel__body__view">{children}</div>
    </div>
  );
}
