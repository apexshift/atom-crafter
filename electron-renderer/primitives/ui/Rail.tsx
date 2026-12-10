// consumer: generic visual rail primitive used by PanelRail and InspectorRail.
import React, { type ReactNode, type ComponentType, type KeyboardEvent } from 'react';
import Button from './Button.tsx';
import ShortcutTooltip from '../../shortcuts/ShortcutTooltip.tsx';
import { FloatingDelayGroup } from './Tooltip.tsx';
import {
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_WARMUP_MS,
} from '../../shortcuts/tooltipTimings.ts';
import { BY_ID } from '../../../shared/shortcuts/registry.ts';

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
  /** Aria ID namespace for tab / tabpanel cross-references (`${id}-tab-${viewId}`). */
  id: string;
  /** Accessible name of the tablist. */
  'aria-label': string;
  /** Tablist orientation. Defaults to vertical. */
  'aria-orientation'?: 'vertical' | 'horizontal';
  /** Tabs rendered in the footer cluster, above `footer` (e.g. Tours). */
  footerTabs?: RailTab[];
  /** A group of its own above the footer cluster (e.g. Code and Terminal). */
  aboveFooter?: ReactNode;
  /** Optional footer rendered after a spacer + divider (e.g. the shortcuts button). */
  footer?: ReactNode;
  iconSize?: number;
  /** Extra class(es) appended to the root div.rail element. */
  className?: string;
}

function flatTabs(groups: RailTab[][]): RailTab[] {
  return groups.flat();
}

export default function Rail({
  groups,
  active,
  onSelect,
  side,
  id: railId,
  'aria-label': ariaLabel,
  'aria-orientation': ariaOrientation = 'vertical',
  footerTabs,
  aboveFooter,
  footer,
  iconSize = 20,
  className,
}: RailProps): React.JSX.Element {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(e.key)) return;

    const buttons = [
      ...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'),
    ];
    if (buttons.length === 0) return;

    // eslint-disable-next-line local/no-unvalidated-assertion
    const currentIndex = buttons.indexOf(document.activeElement as HTMLElement);
    if (currentIndex < 0) return;

    let nextIndex = currentIndex;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % buttons.length;
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + buttons.length) % buttons.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = buttons.length - 1;
    }

    e.preventDefault();
    buttons[nextIndex].focus();
  };

  const tabs = [...flatTabs(groups), ...(footerTabs ?? [])];
  const focusId = active != null && tabs.some((t) => t.id === active)
    ? active
    : tabs[0]?.id;

  const renderTab = ({ id, commandId, Icon }: RailTab) => {
    const isActive = active === id;
    const label = BY_ID[commandId]?.label ?? id;
    return (
      <ShortcutTooltip key={id} commandId={commandId} side={side} align="center">
        <Button
          icon={<Icon size={iconSize} />}
          active={isActive}
          data-tab={id}
          role="tab"
          aria-selected={isActive ? 'true' : 'false'}
          aria-label={label}
          id={`${railId}-tab-${id}`}
          aria-controls={`${railId}-view-${id}`}
          tabIndex={id === focusId ? 0 : -1}
          onClick={() => onSelect(id)}
        />
      </ShortcutTooltip>
    );
  };

  const hasFooter = aboveFooter != null || (footerTabs?.length ?? 0) > 0 || footer != null;

  return (
    <div
      id={railId}
      className={['rail', className].filter(Boolean).join(' ')}
      role="tablist"
      aria-orientation={ariaOrientation}
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
    >
      <FloatingDelayGroup
        delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
        timeoutMs={TOOLTIP_WARMUP_MS}
      >
        {groups.map((group, gi) => (
          <React.Fragment key={group[0].id}>
            {gi > 0 && <div className="rail-divider" role="separator" />}
            {group.map((tab) => renderTab(tab))}
          </React.Fragment>
        ))}
        {hasFooter && (
          <>
            <span className="rail-spacer" />
            {aboveFooter != null && (
              <>
                <div className="rail-divider" role="separator" />
                {aboveFooter}
              </>
            )}
            <div className="rail-divider" role="separator" />
            {footerTabs?.map((tab) => renderTab(tab))}
            {footer}
          </>
        )}
      </FloatingDelayGroup>
    </div>
  );
}
