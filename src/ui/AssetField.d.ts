export interface AssetFieldProps {
  value: string;
  onChange?: (value: string, immediate?: boolean) => void;
  mediaKind?: string;
  projectPath?: string;
  showModeToggle?: boolean;
  /** 'asset' | 'url' — overrides the value-sniffing default. */
  initialMode?: string;
  plainLabel?: string;
  onDimensions?: (size: { w: number; h: number }) => void;
  onPickEntry?: (entry: unknown) => void;
  srcRel?: string;
  baseDir?: string;
  onCurrentDimensions?: (size: { w: number; h: number }) => void;
}

export default function AssetField(props: AssetFieldProps): JSX.Element;
