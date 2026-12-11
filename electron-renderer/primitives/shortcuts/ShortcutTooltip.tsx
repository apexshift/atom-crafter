// Two-stage shortcut tooltip (#161).
// Resolves label, description and primary binding from a command id. An
// unknown id is an error at the component, not a blank tooltip.

import React, { useState } from 'react';
import { BY_ID, acceleratorFor } from '../../../shared/shortcuts/registry.ts';
import { acceleratorParts } from '../../../shared/shortcuts/acceleratorParts.ts';
import { ipc } from '../../platform/ipc.ts';
import KeycapChip from './KeycapChip.tsx';
import Tooltip, { type TooltipSource, type TooltipSide, type TooltipAlign } from '../ui/Tooltip.tsx';
import {
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_STAGE2_DELAY,
} from '../ui/tooltipTimings.ts';
import { useDelay } from '../../framework/index.ts';

interface ShortcutTooltipProps {
  /** Registry command id. Throws at render if unknown. */
  commandId: string;
  children: React.ReactElement;
  /** Override the registry label — use when button text differs from menu text. */
  label?: string;
  /** Which side to show the tooltip on. Defaults to 'right' (vertical rails). */
  side?: TooltipSide;
  /** Alignment along the side axis. Defaults to 'start'. */
  align?: TooltipAlign;
}

type Stage = 0 | 1 | 2;

export default function ShortcutTooltip({ commandId, children, label, side, align }: ShortcutTooltipProps) {
  const command = BY_ID[commandId];
  if (!command) {
    throw new Error(`ShortcutTooltip: unknown command id "${commandId}"`);
  }

  const displayLabel = label ?? command.label;
  const description  = command.description;
  const parts        = acceleratorParts(acceleratorFor(commandId), ipc.platform);

  const [stage, setStage] = useState<Stage>(0);
  const [hoverOpens, setHoverOpens] = useState(0);

  useDelay(
    () => {
      if (stage === 1) setStage(2);
    },
    TOOLTIP_STAGE2_DELAY,
    [stage, hoverOpens],
  );

  const handleOpenChange = (open: boolean, source: TooltipSource) => {
    if (open) {
      if (source === 'focus') {
        setStage(2);
      } else {
        setStage(1);
        setHoverOpens((n) => n + 1);
      }
    } else {
      setStage(0);
    }
  };

  const content = stage === 0 ? null : (
    <div className="s-tooltip-body" data-expanded={stage === 2 || undefined}>
      <div className="s-tooltip-row">
        <span className="s-tooltip-label">{displayLabel}</span>
        <KeycapChip parts={parts} />
      </div>
      {stage === 2 && (
        <>
          <div className="s-tooltip-divider" />
          <p className="s-tooltip-desc">{description}</p>
        </>
      )}
    </div>
  );

  return (
    <Tooltip
      id={commandId}
      content={content}
      side={side}
      align={align}
      delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
      onOpenChange={handleOpenChange}
    >
      {children}
    </Tooltip>
  );
}
