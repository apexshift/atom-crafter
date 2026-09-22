export function splitDeclarations(text: string): string[];
export function expandDeclarations(value: string): string;
export function collapseDeclarations(text: string): string;

export interface StyleEditorProps {
  value: string;
  onChange?: (text: string) => void;
  autoFocus?: boolean;
  placeholder?: string;
}

export default function StyleEditor(props: StyleEditorProps): JSX.Element;
