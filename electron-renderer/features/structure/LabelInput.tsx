import { useRef, type SyntheticEvent } from 'react';
import { useFocusOnMount } from '../../framework/index.ts';

export default function LabelInput({ value, onDone }: { value: string; onDone: (text: string | null, refocus: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useFocusOnMount(ref, { select: true });
  const finish = (text: string | null, refocus: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(text, refocus);
  };
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  return (
    <input
      ref={ref}
      type="text"
      className="row-label-input"
      aria-label="Rename label"
      placeholder="Label"
      defaultValue={value}
      spellCheck={false}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(e.currentTarget.value, true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(null, true);
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value, false)}
      onClick={stop}
      onDoubleClick={stop}
      onMouseDown={stop}
      onContextMenu={stop}
    />
  );
}
