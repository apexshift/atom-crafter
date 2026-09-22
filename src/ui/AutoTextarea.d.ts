import type { TextareaHTMLAttributes } from 'react';

export interface AutoTextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> {
  value: string;
  minRows?: number;
}

export default function AutoTextarea(props: AutoTextareaProps): JSX.Element;
