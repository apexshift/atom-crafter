// The small glyph a prop's type renders as in the list row: T for string, a
// toggle for boolean, # for number, and braces for anything else (custom
// types, literal unions, arrays, …) — enough to scan the list at a glance
// without reading every type string.

import React from 'react';
import { BracesIcon, FieldNumberIcon, FieldSwitchIcon, TextIcon } from '../../primitives/icons/index.ts';

export type PropertyTypeKind = 'string' | 'number' | 'boolean' | 'other';

export function propertyTypeKind(type: string): PropertyTypeKind {
  const trimmed = type.trim();
  if (trimmed === 'string') return 'string';
  if (trimmed === 'number') return 'number';
  if (trimmed === 'boolean') return 'boolean';
  return 'other';
}

const ICON_BY_KIND: Record<PropertyTypeKind, React.ComponentType<{ size?: number; className?: string }>> = {
  string: TextIcon,
  number: FieldNumberIcon,
  boolean: FieldSwitchIcon,
  other: BracesIcon,
};

const LABEL_BY_KIND: Record<PropertyTypeKind, string> = {
  string: 'string',
  number: 'number',
  boolean: 'boolean',
  other: 'other type',
};

export type PropertyTypeIconProps = {
  type: string;
  size?: number;
  className?: string;
};

export default function PropertyTypeIcon({ type, size = 12, className }: PropertyTypeIconProps) {
  const kind = propertyTypeKind(type);
  const Icon = ICON_BY_KIND[kind];
  return <Icon size={size} className={className} data-kind={kind} aria-label={LABEL_BY_KIND[kind]} />;
}
