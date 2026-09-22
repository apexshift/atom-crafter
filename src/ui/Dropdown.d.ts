export const POPUP_GAP: number;
export function popupBox(
  rect: { top: number; bottom: number },
  wanted: number,
  winH: number,
): { top?: number; bottom?: number; maxHeight?: number };

export interface DropdownOption {
  value: string;
  label: string;
  dim?: boolean;
  hint?: string;
  icon?: unknown;
}

export interface DropdownProps {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  className?: string;
  menuClassName?: string;
  placeholder?: string;
  livePreview?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
}

export default function Dropdown(props: DropdownProps): JSX.Element;
