import {
  DashedEyeIcon,
  EyeOffIcon,
  HideIcon,
  PointerEventsNoneIcon,
} from '../../primitives/icons/index.ts';
import type { StructureRow } from './rowList.ts';

export function StructureRowMarkers({
  row,
  empty,
  cssHidden,
  inert,
  onShowElement,
  onShowOnCanvas,
}: {
  row: StructureRow;
  empty: boolean;
  cssHidden: boolean;
  inert: boolean;
  onShowElement?: ((nodeId: string) => void) | undefined;
  onShowOnCanvas?: ((nodeId: string) => void) | undefined;
}) {
  if (!row.siteHidden && !row.canvasHidden && !empty && !cssHidden && !inert) return null;
  return (
    <span className="node-empty">
      {row.siteHidden ? (
        <button
          type="button"
          className="ghost row-hide-btn"
          aria-label="Show element"
          title="Show element"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onShowElement?.(row.nodeId);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <EyeOffIcon size={13} />
        </button>
      ) : null}
      {row.canvasHidden ? (
        <button
          type="button"
          className="ghost row-hide-btn"
          aria-label="Show on canvas"
          title="Show on canvas"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onShowOnCanvas?.(row.nodeId);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <DashedEyeIcon size={13} />
        </button>
      ) : null}
      {empty ? (
        <span title="Renders nothing on the page with its current props">
          <HideIcon size={13} />
        </span>
      ) : null}
      {cssHidden && !empty ? (
        <span title="display: none — on the page, not drawn">
          <HideIcon size={13} />
        </span>
      ) : null}
      {inert ? (
        <span title="pointer-events: none — drawn, but takes no clicks">
          <PointerEventsNoneIcon size={13} />
        </span>
      ) : null}
    </span>
  );
}
