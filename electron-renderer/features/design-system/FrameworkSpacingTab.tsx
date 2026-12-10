import React, { useEffect } from 'react';
import { ATOM_FRAMEWORK_PRESET } from '../../primitives/tokens/framework-engine.ts';
import type { FrameworkScaleGroup, FrameworkSpacingSettings } from '../../../shared/frameworkSettings.ts';
import FrameworkScaleEditor from './FrameworkScaleEditor.jsx';
import MoreMenu from '../../primitives/ui/MoreMenu.jsx';
import SectionBlock from '../../primitives/ui/SectionBlock.tsx';

function defaultSpacingGroup(): FrameworkScaleGroup {
  const group = ATOM_FRAMEWORK_PRESET.spacing?.[0];
  if (!group) {
    throw new Error('ATOM_FRAMEWORK_PRESET.spacing is missing its base group');
  }
  return group;
}

const DEFAULT_GROUP = defaultSpacingGroup();

function nextNaming(groups: FrameworkScaleGroup[]): string {
  const used = new Set(groups.map((g) => g.namingConvention));
  if (!used.has('space')) return 'space';
  let n = 2;
  while (used.has(`space-${n}`)) n += 1;
  return `space-${n}`;
}

export interface FrameworkSpacingTabProps {
  spacing?: FrameworkSpacingSettings | null;
  onChange: (spacing: FrameworkSpacingSettings) => void;
}

export default function FrameworkSpacingTab({ spacing, onChange }: FrameworkSpacingTabProps) {
  const groups = spacing?.length ? spacing : [DEFAULT_GROUP];

  useEffect(() => {
    if (!spacing?.length) onChange([DEFAULT_GROUP]);
  }, [spacing]);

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
          renameAriaLabel="Space scale name"
          headerAction={
            groups.length > 1 ? (
              <MoreMenu
                title={`Options for ${group.namingConvention || 'space scale'}`}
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
          <FrameworkScaleEditor
            group={group}
            onChange={(next) => patch(index, next)}
            labels={{
              sizeMin: 'Min Size',
              sizeMax: 'Max Size',
              prefix: 'space',
              preview: 'bars',
            }}
          />
        </SectionBlock>
      ))}
      <button
        type="button"
        className="framework-scale-create"
        onClick={() =>
          onChange([...groups, { ...DEFAULT_GROUP, namingConvention: nextNaming(groups) }])
        }
      >
        Create a space scale
      </button>
    </div>
  );
}
