export interface DataQuery {
  collection: string;
  name: string;
}

export interface DataTreeNode {
  path: string;
  key: string;
  kind?: string;
  preview?: string;
  children?: DataTreeNode[] | null;
  missing?: boolean;
  lazy?: boolean;
  pickable?: boolean;
  section?: string;
  query?: DataQuery | null;
}

export interface DataPickerEntries {
  count: number;
  index: number;
  label: string;
  onStep: (direction: number) => void;
}

export interface DataPickerProps {
  tree: DataTreeNode[] | null;
  current?: string | null;
  entries?: DataPickerEntries | null;
  onPick: (path: string, query: DataQuery | null) => void;
  onExpand?: (node: DataTreeNode) => void;
  onWrite?: () => void;
  /** Opens whatever defines the value this picker was opened ON. Absent when
   *  the picker wasn't opened on anything, or when nothing findable defines it. */
  onEdit?: () => void;
  editLabel?: string;
  footer?: boolean;
}

export default function DataPicker(props: DataPickerProps): JSX.Element;
