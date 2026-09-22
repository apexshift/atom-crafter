export interface ListFieldProps {
  value?: string;
  placeholder?: string;
  onChange: (text: string, immediate: boolean) => void;
}

export default function ListField(props: ListFieldProps): JSX.Element;
