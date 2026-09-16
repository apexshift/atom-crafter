import React, { useEffect } from 'react';
import { ATOM_FRAMEWORK_PRESET } from '../framework-engine.ts';
import FrameworkScaleEditor from './FrameworkScaleEditor.jsx';

// The Typography tab body: one scale group, edited in place.

const DEFAULT_GROUP = ATOM_FRAMEWORK_PRESET.typography[0];

export default function FrameworkTypographyTab({ typography, preferences, onChange, onChangePreferences }) {
  const group = typography?.[0] ?? DEFAULT_GROUP;

  useEffect(() => {
    if (!typography?.length) onChange([DEFAULT_GROUP]);
  }, [typography]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <FrameworkScaleEditor
      group={group}
      preferences={preferences}
      onChange={(next) => onChange([next])}
      onChangePreferences={onChangePreferences}
    />
  );
}
