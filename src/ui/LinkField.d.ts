import type { PropValue } from '../panels/propBindings.tsx';

export interface LinkFieldContext {
  pages?: { name: string; route: string }[];
  sectionIds?: string[];
  projectPath?: string;
}

export interface LinkFieldProps {
  value?: PropValue;
  context: LinkFieldContext;
  onChange: (value: { type: 'string'; value: string }, immediate?: boolean) => void;
}

export default function LinkField(props: LinkFieldProps): JSX.Element;
