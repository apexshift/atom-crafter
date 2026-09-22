import type { ForwardRefExoticComponent, RefAttributes } from 'react';

export type BindPart = { text: string; expr?: undefined } | { expr: string; text?: undefined };

export interface BindInputApi {
  insert(path: string): void;
  replace(chip: Element, path: string): void;
  focus(): void;
}

export interface BindInputProps {
  parts: BindPart[] | null;
  placeholder?: string;
  onChange?: (parts: BindPart[]) => void;
  onChipClick?: (chip: Element) => void;
  onFocus?: () => void;
  onBlur?: (e: React.FocusEvent) => void;
}

declare const BindInput: ForwardRefExoticComponent<BindInputProps & RefAttributes<BindInputApi>>;
export default BindInput;
