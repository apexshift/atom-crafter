// consumer: CmsPanel only — its WordPress group.
// The CMS panel's WordPress group: read-only collections pulled from the
// project's WordPress sources, as a top-level entry and as the opened list.

import { ChevronRightIcon, CollectionIcon, GearIcon, HideIcon } from "../../primitives/icons/index.ts";
import type { WpCollectionMeta, WpRow } from "./cmsPanelModel.ts";

export function WpGroupEntry({
  count,
  onOpen,
  onOpenDataSources,
}: {
  count: number;
  onOpen: () => void;
  onOpenDataSources?: () => void;
}) {
  return (
    <div
      className="cms-collection cms-collection--wp-group"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      title="WordPress — read-only collections"
    >
      <div className="cms-collection__head">
        <div className="cms-collection__head__title">
          <CollectionIcon size={14} />
          <span className="cms-collection-name">WordPress</span>
        </div>
        {onOpenDataSources && (
          <button
            className="ghost row-action"
            title="Manage in Data Sources"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDataSources();
            }}
          >
            <GearIcon size={13} />
          </button>
        )}
      </div>

      <div className="cms-collection__body">
        <span className="cms-collection-count">
          {count === 1 ? "1 collection" : `${count} collections`}
        </span>
      </div>
    </div>
  );
}

export function WpCollectionList({
  rows,
  selectedContent,
  onRetry,
  onOpenDataSources,
  onSelectContent,
  onSelectWpCollection,
}: {
  rows: WpRow[];
  selectedContent: string | null | undefined;
  onRetry: () => void;
  onOpenDataSources?: () => void;
  onSelectContent: (name: string) => void;
  onSelectWpCollection?: (meta: WpCollectionMeta) => void;
}) {
  if (rows.length === 0) {
    return (
      <div className="props-empty">
        WordPress site unreachable.
        <div style={{ marginTop: 8 }}>
          <button
            className="primary"
            style={{ marginRight: 8 }}
            onClick={onRetry}
          >
            Retry
          </button>
          {onOpenDataSources && (
            <button className="ghost" onClick={onOpenDataSources}>
              Check connection in Data Sources
            </button>
          )}
        </div>
      </div>
    );
  }

  const select = (row: WpRow) => {
    if (row.sourceId && row.restBase && onSelectWpCollection) {
      onSelectWpCollection({
        name: row.collectionName,
        label: row.label,
        sourceId: row.sourceId,
        restBase: row.restBase,
      });
    } else {
      onSelectContent(row.collectionName);
    }
  };

  return (
    <>
      {rows.map((row) => (
        <div
          key={row.key}
          className={`cms-collection ${selectedContent === row.collectionName ? "on" : ""}`}
          role="button"
          tabIndex={0}
          onClick={() => select(row)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              select(row);
            }
          }}
          title="WordPress — read-only"
        >
          <div className="cms-collection__head">
            <div className="cms-collection__head__title">
              <HideIcon size={14} />
              <span className="cms-collection-name">{row.label}</span>
            </div>
            <span className="cms-collection-chevron">
              <ChevronRightIcon size={10} />
            </span>
          </div>
        </div>
      ))}
    </>
  );
}
