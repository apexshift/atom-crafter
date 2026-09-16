import React, { useEffect } from 'react';
import { ATOM_FRAMEWORK_PRESET } from '../framework-engine.ts';
import FrameworkScaleEditor from './FrameworkScaleEditor.jsx';
import MoreMenu from '../ui/MoreMenu.jsx';
import SectionBlock from '../ui/SectionBlock.tsx';

const DEFAULT_GROUP = ATOM_FRAMEWORK_PRESET.typography[0];

function nextNaming(groups) {
  const used = new Set(groups.map((g) => g.namingConvention));
  if (!used.has('text')) return 'text';
  let n = 2;
  while (used.has(`text-${n}`)) n += 1;
  return `text-${n}`;
}

export default function FrameworkTypographyTab({ typography, preferences, onChange, onChangePreferences }) {
  const groups = typography?.length ? typography : [DEFAULT_GROUP];

  useEffect(() => {
    if (!typography?.length) onChange([DEFAULT_GROUP]);
  }, [typography]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (index, next) => {
    const list = [...groups];
    list[index] = next;
    onChange(list);
  };

  return (
    <div className="framework-type-scales">
      {groups.map((group, index) => (
        <SectionBlock
          key={index}
          label={group.namingConvention || ''}
          defaultOpen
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
          <FrameworkScaleEditor
            group={group}
            preferences={preferences}
            onChange={(next) => patch(index, next)}
            onChangePreferences={index === 0 ? onChangePreferences : undefined}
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
        Create a type scale
      </button>
    </div>
  );
}
