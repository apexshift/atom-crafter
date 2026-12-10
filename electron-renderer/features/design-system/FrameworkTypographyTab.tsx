import React, { useEffect } from 'react';
import { ATOM_FRAMEWORK_PRESET } from '../../primitives/tokens/framework-engine.ts';
import type { FrameworkScaleGroup, FrameworkTypographySettings } from '../../../shared/frameworkSettings.ts';
import FrameworkScaleEditor from './FrameworkScaleEditor.jsx';
import MoreMenu from '../../primitives/ui/MoreMenu.jsx';
import SectionBlock from '../../primitives/ui/SectionBlock.tsx';

function defaultTypographyGroup(): FrameworkScaleGroup {
  const group = ATOM_FRAMEWORK_PRESET.typography?.[0];
  if (!group) {
    throw new Error('ATOM_FRAMEWORK_PRESET.typography is missing its base group');
  }
  return group;
}

const DEFAULT_GROUP = defaultTypographyGroup();

function nextNaming(groups: FrameworkScaleGroup[]): string {
  const used = new Set(groups.map((g) => g.namingConvention));
  if (!used.has('text')) return 'text';
  let n = 2;
  while (used.has(`text-${n}`)) n += 1;
  return `text-${n}`;
}

export interface FrameworkTypographyTabProps {
  typography?: FrameworkTypographySettings | null;
  onChange: (typography: FrameworkTypographySettings) => void;
}

export default function FrameworkTypographyTab({ typography, onChange }: FrameworkTypographyTabProps) {
  const groups = typography?.length ? typography : [DEFAULT_GROUP];

  useEffect(() => {
    if (!typography?.length) onChange([DEFAULT_GROUP]);
  }, [typography]);

  const patch = (index: number, next: FrameworkScaleGroup) => {
    const list = [...groups];
    list[index] = next;
    onChange(list);
  };

  return (
    <div className="framework-type-scales">
      {groups.map((group, index) => (
        <SectionBlock
          key={index}
          defaultOpen={groups.length === 1}
          label={group.namingConvention || ''}
          onRename={(name) => patch(index, { ...group, namingConvention: name })}
          renameAriaLabel="Type scale name"
          headerAction={
            groups.length > 1 ? (
              <MoreMenu
                title={`Options for ${group.namingConvention || 'type scale'}`}
                items={[
                  {
                    label: 'Delete',
                    danger: true,
                    onSelect: () => onChange(groups.filter((_, at) => at !== index)),
                  },
                ]}
              />
            ) : null
          }
        >
          <FrameworkScaleEditor group={group} onChange={(next) => patch(index, next)} />
        </SectionBlock>
      ))}
      <button
        type="button"
        className="framework-scale-create"
        onClick={() =>
          onChange([...groups, { ...DEFAULT_GROUP, namingConvention: nextNaming(groups) }])
        }
      >
        Create a type scale
      </button>
    </div>
  );
}
