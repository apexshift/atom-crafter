// consumer: CmsPanel only — its Content collections group.
// The CMS panel's "Content collections" group: the collections the project's
// content config declares, as a top-level entry and as the opened list.

import { CmsIcon, ChevronRightIcon, CollectionIcon, HideIcon } from "../primitives/icons/index.ts";
import type { ContentCollectionSummary } from "../platform/ipc";
import { labelize } from "../schema/cmsSchema.js";
import { contentLoader } from "./cmsPanelModel.ts";

export function ContentGroupEntry({
  count,
  configPath,
  onOpen,
}: {
  count: number;
  configPath: string | undefined;
  onOpen: () => void;
}) {
  return (
    <div
      className="cms-collection"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      title={configPath ? `Declared in ${configPath}` : undefined}
    >
      <CollectionIcon size={14} />
      <span className="cms-collection-name">Content collections</span>
      <span className="cms-collection-count">
        {count === 1 ? "1 collection" : `${count} collections`}
      </span>
      <span className="cms-collection-chevron" aria-hidden="true">
        <ChevronRightIcon size={10} />
      </span>
    </div>
  );
}

export function ContentCollectionList({
  collections,
  selectedContent,
  onSelectContent,
}: {
  collections: ContentCollectionSummary[];
  selectedContent: string | null | undefined;
  onSelectContent: (name: string) => void;
}) {
  return (
    <>
      {collections.map((c) => {
        const loader = contentLoader(c.loader);
        return (
          <div
            key={c.name}
            className={`cms-collection ${selectedContent === c.name ? "on" : ""} ${c.error ? "broken" : ""}`}
            onClick={() => onSelectContent(c.name)}
            title={
              c.editable
                ? `${loader?.kind === "file" ? loader.file : loader?.base} — ${loader?.kind} loader`
                : "Built by a loader in this project: read-only"
            }
          >
            {c.editable ? <CmsIcon size={14} /> : <HideIcon size={14} />}
            <span className="cms-collection-name">{labelize(c.name)}</span>
            <span className="cms-collection-count">
              {c.error
                ? "unreadable"
                : c.count === 1
                  ? "1 entry"
                  : `${c.count} entries`}
            </span>
            <span className="cms-collection-chevron">
              <ChevronRightIcon size={10} />
            </span>
          </div>
        );
      })}
    </>
  );
}
