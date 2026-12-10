// consumer: shared curated prop type catalogue for PropertyType + list legend (#399)
// Curated prop type catalogue shared by the PropertyEditor type picker and the
// Component Props list legend (#399). Keep labels/descriptions author-facing.

import React from 'react';
import type { SelectOption } from '../../../primitives/ui/Select.tsx';
import {
  BracesIcon,
  CalendarIcon,
  CloseIcon,
  CodeIcon,
  CollectionIcon,
  ComponentPropertiesIcon,
  FieldNumberIcon,
  FieldSwitchIcon,
  HelpCircleIcon,
  HistoryIcon,
  ListIcon,
  MoreIcon,
  PointerEventsNoneIcon,
  SlotIcon,
  SparkleIcon,
  TagIcon,
  TextIcon,
} from '../../../primitives/icons/index.ts';
import { UNION_TYPE_SEED } from '../component-model/propertyOptions.ts';

export type PropertyTypeCatalogueEntry = SelectOption<string> & {
  /** One-line author-facing description for the list legend. */
  description: string;
};

export const PROPERTY_TYPE_CATALOGUE: readonly PropertyTypeCatalogueEntry[] = [
  { value: 'string', label: 'string', description: 'Text / link', icon: React.createElement(TextIcon, { size: 14 }) },
  { value: 'number', label: 'number', description: 'Numeric value', icon: React.createElement(FieldNumberIcon, { size: 14 }) },
  {
    value: 'boolean',
    label: 'boolean',
    description: 'Switch',
    icon: React.createElement(FieldSwitchIcon, { size: 14 }),
  },
  {
    value: UNION_TYPE_SEED,
    label: 'Options (union)',
    description: 'Literal choices',
    icon: React.createElement(ComponentPropertiesIcon, { size: 14 }),
  },
  {
    value: 'readonly string[]',
    label: 'Array',
    description: 'readonly string[]',
    icon: React.createElement(ListIcon, { size: 14 }),
  },
  {
    value: 'readonly [string, number]',
    label: 'Tuple',
    description: 'readonly [string, number]',
    icon: React.createElement(CollectionIcon, { size: 14 }),
  },
  {
    value: 'Record<string, unknown>',
    label: 'Record',
    description: 'Object / attributes',
    icon: React.createElement(BracesIcon, { size: 14 }),
  },
  {
    value: 'object',
    label: 'object',
    description: 'Plain object',
    icon: React.createElement(BracesIcon, { size: 14 }),
  },
  {
    value: '(value: string) => void',
    label: 'Function',
    description: 'Callback',
    icon: React.createElement(CodeIcon, { size: 14 }),
  },
  {
    value: 'Date',
    label: 'Date',
    description: 'Date value',
    icon: React.createElement(CalendarIcon, { size: 14 }),
  },
  {
    value: 'Promise<string>',
    label: 'Promise',
    description: 'Promise<string>',
    icon: React.createElement(HistoryIcon, { size: 14 }),
  },
  {
    value: 'bigint',
    label: 'bigint',
    description: 'Big integer',
    icon: React.createElement(FieldNumberIcon, { size: 14 }),
  },
  {
    value: 'symbol',
    label: 'symbol',
    description: 'Unique symbol',
    icon: React.createElement(TagIcon, { size: 14 }),
  },
  {
    value: 'null',
    label: 'null',
    description: 'Null',
    icon: React.createElement(CloseIcon, { size: 14 }),
  },
  {
    value: 'undefined',
    label: 'undefined',
    description: 'Undefined',
    icon: React.createElement(MoreIcon, { size: 14 }),
  },
  {
    value: 'unknown',
    label: 'unknown',
    description: 'Unknown value',
    icon: React.createElement(HelpCircleIcon, { size: 14 }),
  },
  {
    value: 'never',
    label: 'never',
    description: 'Impossible value',
    icon: React.createElement(PointerEventsNoneIcon, { size: 14 }),
  },
  {
    value: 'void',
    label: 'void',
    description: 'No value',
    icon: React.createElement(SlotIcon, { size: 14 }),
  },
  {
    value: 'any',
    label: 'any',
    description: 'Unchecked value',
    icon: React.createElement(SparkleIcon, { size: 14 }),
  },
];

/** Select options for the type picker — same catalogue, with hint = description. */
export const PROPERTY_TYPE_CHOICES: readonly SelectOption<string>[] = PROPERTY_TYPE_CATALOGUE.map(
  ({ value, label, description, icon }) => ({
    value,
    label,
    hint: description,
    icon,
  })
);
