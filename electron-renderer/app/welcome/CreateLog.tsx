import React, { useEffect, type RefObject } from 'react';

/** Hard cap on streamed create-process output kept in the wizard log pane. */
export const CREATE_LOG_CAP = 20_000;

/** Append a chunk, keeping only the trailing CREATE_LOG_CAP characters. */
export function appendCreateLog(prev: string, chunk: string): string {
  return (prev + chunk).slice(-CREATE_LOG_CAP);
}

type CreateLogProps = {
  log: string;
  logRef: RefObject<HTMLPreElement | null>;
  placeholder?: string;
};

/** Scrolling create-process output; keeps the pre pinned to the latest chunk. */
export default function CreateLog({ log, logRef, placeholder = 'Starting…' }: CreateLogProps) {
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log, logRef]);

  return (
    <pre className="create-log" ref={logRef}>
      {log || placeholder}
    </pre>
  );
}
