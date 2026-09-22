import type { RefObject } from 'react';

export interface ExprChipRange {
  from: number;
  to: number;
  path: string;
}

export interface ExprCompletion {
  label: string;
  detail?: string;
  info?: string;
  type?: string;
}

export interface ExprInputApi {
  replaceRange(from: number, to: number, text: string): string | null;
  insert(text: string): string | null;
}

export interface ExprInputProps {
  value: string;
  onChange?: (value: string) => void;
  onCommit?: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  syncValue?: string | null;
  invalid?: boolean;
  multiline?: boolean;
  wrap?: boolean;
  className?: string;
  chip?: string;
  chipsOf?: (text: string) => ExprChipRange[];
  onChipClick?: (chip: ExprChipRange | null) => void;
  apiRef?: RefObject<ExprInputApi | null>;
  completions?: ExprCompletion[];
}

export default function ExprInput(props: ExprInputProps): JSX.Element;
