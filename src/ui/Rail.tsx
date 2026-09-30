// consumer: generic visual rail primitive used by PanelRail and InspectorRail.
import React, { type ReactNode, type ComponentType } from 'react';
import ShortcutTooltip from '../shortcuts/ShortcutTooltip.tsx';
import { FloatingDelayGroup } from './Tooltip.tsx';
import {
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_WARMUP_MS,
} from '../shortcuts/tooltipTimings.ts';

export type RailTab = {
  id: string;
  commandId: string;
  Icon: ComponentType<{ size?: number }>;
};

export interface RailProps {
  groups: RailTab[][];
  active: string | null | undefined;
  onSelect: (id: string) => void;
  /** Tooltip direction — left for the nav rail, right for the inspector rail. */
  side: 'left' | 'right';
  /** Optional footer rendered after a spacer + divider (e.g. the shortcuts button). */
  footer?: ReactNode;
  iconSize?: number;
  /** Extra class(es) appended to the root div.rail element. */
  className?: string;
}

export default function Rail({
  groups,
  active,
  onSelect,
  side,
  footer,
  iconSize = 20,
  className,
}: RailProps): React.JSX.Element {
  return (
    <div className={['rail', className].filter(Boolean).join(' ')}>
      <FloatingDelayGroup
        delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
        timeoutMs={TOOLTIP_WARMUP_MS}
      >
        {groups.map((group, gi) => (
          <React.Fragment key={group[0].id}>
            {gi > 0 && <div className="rail-divider" role="separator" />}
            {group.map(({ id, commandId, Icon }) => (
              <ShortcutTooltip key={id} commandId={commandId} side={side} align="center">
                <button
                  className={`rail-btn ${active === id ? 'on' : ''}`}
                  data-tab={id}
                  onClick={() => onSelect(id)}
                >
                  <Icon size={iconSize} />
                </button>
              </ShortcutTooltip>
            ))}
          </React.Fragment>
        ))}
        {footer != null && (
          <>
            <span className="rail-spacer" />
            <div className="rail-divider" role="separator" />
            {footer}
          </>
        )}
      </FloatingDelayGroup>
    </div>
  );
}
