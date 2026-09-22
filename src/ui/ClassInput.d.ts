export interface ClassInputProps {
  value: string;
  suggestions?: string[];
  onChange: (value: string, immediate?: boolean) => void;
}

export default function ClassInput(props: ClassInputProps): JSX.Element;
