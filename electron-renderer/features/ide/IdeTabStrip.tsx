// consumer: IDE shell custom tab strip — filename, dirty, close (#592).

import { CloseIcon } from '../../primitives/icons/index.ts';
import { fileName } from './fileName.ts';
import type { IdeBufferView } from './ideModeController.ts';

export type IdeTabStripProps = {
  buffers: IdeBufferView[];
  activePath: string | null;
  onActivate: (path: string) => void;
  onClose: (path: string) => void;
};

export default function IdeTabStrip({
  buffers,
  activePath,
  onActivate,
  onClose,
}: IdeTabStripProps) {
  if (buffers.length === 0) return null;

  return (
    <div className="ide-tab-strip" role="tablist" aria-label="Open files">
      {buffers.map((buf) => {
        const active = buf.path === activePath;
        const name = fileName(buf.path);
        return (
          <button
            key={buf.path}
            type="button"
            role="tab"
            aria-selected={active}
            className={`ide-tab${active ? ' on' : ''}${buf.dirty ? ' dirty' : ''}`}
            title={buf.path}
            onClick={() => onActivate(buf.path)}
          >
            <span className="ide-tab-dirty" aria-hidden={!buf.dirty}>
              {buf.dirty ? '●' : ''}
            </span>
            <span className="ide-tab-label">{name}</span>
            <span
              className="ide-tab-close"
              title="Close"
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onClose(buf.path);
              }}
            >
              <CloseIcon size={10} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
